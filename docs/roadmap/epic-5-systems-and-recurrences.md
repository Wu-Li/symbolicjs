# Epic 5: systems, exact elimination and recurrences

**Survey rows:**
- "Systems of elementary algebraic equations" (2 → 4)
- "Exact elimination over rational and finite fields" (1 → 5; rational only)
- "Difference equations and discrete dynamical systems" (1 → 4; linear
  constant-coefficient only)
- As a by-product: "Vector spaces, bases, kernels and images"

**Review:** architect review 1 adopted. Binding decisions are recorded with their owning chapters.
**Release:** 0.12.0 prepared on `roadmap`. E5.1–E5.5 are complete. **Depends on:** E2 (univariate core and gcd, rational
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
| `rref(matrix, options?)` | `RrefResult` with matrix-valued `value` and `pivots` on success |
| `rank(matrix, options?)` | `RankResult` with integer `value` on success |
| `nullspace(matrix, options?)` | `MatrixResult` with an `ArrayNode` of basis vectors |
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

**Placement:** the matrix functions go in `algebra`. `solveSystem` and
`solveRecurrence` go in a new top-level `symbolicjs/systems` group (depending on
`solve` and `algebra`), with an internal strategy list. They are not
`solveEquation` strategies under `solvers/`.

**Name collisions (cross-cutting, fixed early as E1.0):**
- `importDependencies` skips only names it installed itself, and throws on any
  other collision.
- Before each release, the collision test runs against the latest MathJS 15.x.

**Input validation.** `solveSystem` is real-domain only. Ragged matrices, duplicate targets and zero equations throw a TypeError.

## Chapters

### E5.1 Fraction-free elimination

Implement rref, rank, nullspace, determinant and inverse in symbolicjs/algebra and full install. This is the first E5 chapter. The public result clauses in this chapter apply to exact matrix operations. No linear-system dispatcher or numerical linear algebra in this chapter.

- Principles 1, 2, 4, 5, 8. Read rectangular nested arrays, MathJS ArrayNode arrays or MathJS Matrix values. Read a configured instance's finite number, bigint, Fraction, BigNumber, expression node and expression string entries exactly, using the shared exact literal reader and sparse multivariate primitives. Accept expressions formed by +, -, *, / and exact integer powers of free real parameters. No opaque function atoms or configured approximate named constants. An assumption equating one parameter with an exact rational may specialize every entry before reading; otherwise ask strict predicate queries on polynomial numerators when considering a pivot. A rational reader owner holds reduced Q(parameters) pairs and original divisor guards, using existing multivariate gcd/exactDivide and cross-product identities. Bound dimensions, variables, degree, coefficients and weighted work before arithmetic. Test large exact decimals, rational nested denominator holes, rounded-but-nonintegral exponents and zero denominator specializations.
- Principles 1, 3, 4, 5. Clear each input row's polynomial denominators with a bounded product on the original domain and use fraction-free Bareiss elimination. Use a nonzero known numeric pivot first, then a certified symbolic pivot and then a generic eligible pivot. Use deterministic row tie breaks and preserve sign of row swaps. For a square matrix, the signed final Bareiss pivot gives the determinant after correction by the product of the original row scales. A missing pivot proves the formal determinant is zero. Determinant should avoid any symbolic nonzero assumption that is merely an algorithmic pivot, using exact polynomial Bareiss divisions with nonzero polynomials in the fraction field and its fraction-free polynomial identity, valid on all original denominator guards. For rref/nullspace/rank use sufficient conditions on the chosen pivot branch and certify both rank bounds, including the exactly zero trailing block. Zero assumptions observed under the caller's specialization must apply to the input as a whole; avoid replacing a single intermediate Bareiss entry under a parameter fact without preserving the polynomial identity. Use bounded Q(parameters) row reduction for selected branch cases when sparse fraction-free division is inconclusive on specialized facts, or return partial. Include rank of diag(1,a) with a=0, a≠0, and unconstrained; include order/permutation and rectangular rank-zero examples.
- Principles 1, 4, 7. For row-cleared P=D·A, inverse uses adj(P)·D/det(P), with exact confirmation that the resulting denominators divide det(P) and the original divisor conditions remain intact. Verify the identity A*inverse(A)=I over exact rational-function cross products. For singular matrices return a typed singular outcome unsupported with reason, consistent with ExpressionResult; never emit inverse division by an identically zero polynomial. For rref and nullspace verify row-equivalence evidence and independent exact residuals. For rank, verify a pivot minor lower bound and the justified trailing-zero upper bound. A budget stop is a limit, not a singular claim. Worked numeric case A=[[1,2],[3,4]] has determinant -2 and exact inverse [[-2,1],[3/2,-1/2]], checked by multiplication. Worked symbolic case diag(1,a) has rank 2 under nonzero(a); exact specialization a=0 yields rank 1.
- Principles 1, 3, 4, 7. Preserve all original denominator guards and validate assumptions. Generic eligible nonzero conditions can move to assumed. All mode keeps conditions and discloses the zero case with a specialization node in excluded metadata. For a non-generic unresolved pivot provide a separate MatrixPartial result with verified branch data if available, unresolved conditions/excluded cases and the reason; do not broaden the shared ExpressionResult union for other operations. An unproved pivot under residual algebraic equality assumptions remains partial because the caller’s parameter locus can lie entirely in its zero set. A generalized branch uses a witnessed proof or returns partial. On representation-preserving row permutations, compare certified rank, nullspace, RREF and determinant sign with original inputs. Add independent rational fixtures by constructing full-rank, deficient, swapped and denominator-bearing matrices, plus a symbolic 2x2 inverse with only the determinant condition.
- Principles 2, 4, 6, 7, 8. Use a private generic arithmetic/elimination owner that E5.2 can use to reduce an augmented matrix without restating policies. Return frozen outcomes and MathJS ArrayNode values, rref pivots, named rank result, and existing options with explicit limits. Do not mutate matrix entries or assumptions. Add factories to algebraDependencies, public signatures, package manifests, docs, changelog and conformance evidence. Verify full/group install parity, revived ArrayNodes, limits/retry, collision, package contents, bundle ceilings and full commit gate.

**Review record.** On 2026-11-30 the Codex project Architect reviewed
`a24a3059c1c7` and returned revise, then proceed with the exact folds. The
final-pivot determinant, row-scaled adjugate, minor and trailing-block rank
witnesses, exact whole-input parameter specialization, and explicit residual
equality cases implement these folds. The accepted input grammar keeps original
denominator conditions and interprets numeric literals as exact stored values.

### E5.2 Linear systems

Add solveSystem(equations, targets, options?) to symbolicjs/systems and the full install. Use the reviewed SystemResult kinds and hygienic continuous parameters. Support finite real affine systems over exact rational functions of free real parameters. Nonlinear, unrepresentable or target-domain-restricted paths decline explicitly until the later system chapters.

- Principles 1, 3, 4, 5, 8. Parse strings with the existing EqualityNode parser and accept constructed EqualityNodes. Validate a nonempty equation list, distinct free-symbol targets, real domain, options and parameter-only assumptions. Collect original definedness with the E5.1 exact field reader on all symbols. Require each original guard and denominator to be target-free. For lhs-rhs, inspect the exact sparse numerator. Target exponents sum to zero or one per term, with the coefficient and denominator living in Q(parameters). Preserve even cancelled original holes. Reject a nonlinear term, unsupported node, or target restriction rather than treating it as affine. Pin negative guards, x/x=1 declining for a target hole, rational parameter coefficients and exact cancelling syntactic quadratics.
- Principles 1, 4, 5, 7, 8. Reuse E5.1 whole-input literal specializations before checking guards. Assemble A and b in canonical internal target order with canonically sorted exact rows. Restore caller target order in reported values. The canonical order preserves pivot coverage under both permutations and carry parameter-domain conditions from inputs. Reuse the exact augmented matrix reduction and all-mode solution evidence under the same meter. A pivot in the appended column certifies contradiction; an entirely zero augmented matrix certifies identity; other row-reduced matrices give unique or free solutions. The existence witnesses use the original equations and the branch's exact conditions. Prefer the nonsingular square path with E5.1 adjugate evidence so a unique solution carries its original-definedness conditions and determinant nonzero, without unrelated pivot guards. Square determinants proven zero use the augmented path or become partial when reduction cannot certify the specialized branch. A nonzero-det solution remains a conditional partial when residual assumptions prevent generic coverage. Retain E5.1 unresolved pivot evidence explicitly. Use no automatic generic displacement under residual assumptions when their open locus cannot be certified. Worked example a*x=b gives x=b/a under nonzero(a), and a=0 yields contradiction for b=1 and identity for b=0. In all mode report excluded zero or specialization cases with the earlier conditions needed to reach them.
- Principles 1, 3, 4, 6, 7. Allocate free coordinate names deterministically avoiding targets, all original free symbols, every existing parameter, and configured namespace names. Each solution or family maps targets to exact MathNodes and carries its conditions and a verified witness. Verify every original equation by exact substitution into its parsed AST and rational cross products. Also verify original parameter-only holes are still disclosed and emitted expression denominators are justified by original domain and pivot/determinant guards. A failed or unrepresentable certificate yields partial or unsupported, not a solution labeled proven. Test equations permuted, targets permuted, free-parameter collisions, an underdetermined line and a rectangular consistent system. Compare denoted solution sets, including identity / contradiction conditions. Distinguish unresolved branches from unconditional contradiction in x+y=1, x+y=a.
- Principles 2, 4, 7, 8. Add a SymbolicJS systems group with the solve and algebra dependencies and the new factory. Place SystemOptions and SystemResult, targets, solutions/families, conditions/assumed/excluded and verification in public declarations, and keep SolveResult exhaustive callers unaffected. Reuse deterministic bounded matrix work and charge original traversal, sparse extraction, elimination and verification in the same meter. Exercise work exhaustion, undefined-input outcome, diagnostics, retry, full/group install parity, revived inputs, algebra-only install independence and packed artifacts. Update fixtures, architecture manifests, API and changelog; measure graph and bundle budgets; run the targeted suite, package checks and full commit gate.

**Review record.** The Codex project Architect reviewed `daa1074dd434` on
2026-11-30 and approved implementation after the specified folds. Canonical
row and target order, separate original domain guards, exact simultaneous replay,
a shared work meter and conservative coverage under residual assumptions are binding.
The augmented-column pivot witnesses contradiction only on its certified branch.

**Continuous parameters:**
- Names are hygienic (avoiding targets, free symbols and namespace names) and
  deterministic.
- Permuting the targets may change the parametrization but not the solution set.
  Documented.

### E5.3 Nonlinear systems by triangular substitution

Extend the installed solveSystem dispatch after the exact affine recognizer. Preserve all affine outcomes, only try a bounded triangular strategy on affine declines for nonlinear, unsupported or target-restricted expressions. Keep E5.4 resultant as the next planned strategy. Retain the current public result family, add branch/candidate limits and a partial reason for unresolved nonlinear branches.

- Principles 1, 3, 4, 5, 8. Walk a branch under a single deterministic system work counter. Canonicalize active equation and target selection, retain original EqualityNodes, substitutions and branch guards. Use E5.1's exact rational reader and its recorded masks to find an equation whose exact numerator is affine in one target x, so P=A*x+B with A and B independent of x. Produce both cases: A!=0 gives x=-B/A, and A=0 gives the equations A=0 and B=0 with x still active. A can be declared zero or nonzero only from exact arithmetic or strict certified parameter facts. Record every original divisor guard and recheck it on candidate assignments. Target guards never move to generic assumptions. A worked split for x*y=0 with x^2+y^2=1 chooses x and coefficient y: y≠0 implies x=0 and y=±1; y=0 retains x=±1. Check all four candidates plus x*y=0 with x+y=1, cancelled target poles, and an unresolved parameter zero branch. Bounds cover branch traversal, polynomial reading and exact verification.
- Principles 1, 4, 5, 7. When a rational univariate remainder is reached, derive its integer polynomial by exact arithmetic. Intersect all rational univariate equations by an exact gcd, then use E2 factorization and real-root isolation to establish the total roots. Linear factors give exact rational MathNodes independently of a dyadic bracket. Higher-degree factors with no supported exact MathNode representation are unresolved if they have real roots. Do not hide their remaining roots or treat approximations as exact. Verify rational assignments and original definedness by simultaneous exact substitution into every input equation, including after back-substitution; reject an exact target pole or a proven mismatch. A nonzero symbolic residual that may vanish under parameter conditions remains explicit. Parameter requirements keep unresolved cases labeled partial if their feasible branches are not covered. Use the independent circle-line, product-line, inconsistent polynomial branch and irrational residual cases. Allow exact legacy univariate/isolation strategies only when an independent completeness or definedness argument covers the accepted subclass.
- Principles 1, 4, 5. For the elementary exponential/linear case, use the existing certified inverse builder under the same trusted default registry exp/log meaning and a strictly positive exact rational threshold. Accept an elementary reduced shape exp(x)=c (including rational additive/multiplicative wrappers that are algebraically peeled), where exp is injective on R and the inverse is log(c). If a threshold is positive and the assigned expression remains within the exact replay vocabulary, verify every original equation; otherwise return partial. Recognize exp(0)=1 and exp(log(c))=c for an exact c>0 as exact identities under the default registry; reject unknown functions or configured meanings without their certificate. Test exp(x)=y, y=2 and exp(x)=y, y=1; exp(x)=y, y=0 is contradictory if the original domain is certified.
- Principles 2, 3, 4, 7, 8. Canonical branch order and exact equality of assignments deduplicate finite results, preserving distinct branch conditions. Recheck independence under equation permutation and capture-free renaming. Typed limit covers exhausted work, branches or candidates; never return complete finite from a truncated search. No single-target affine reduction or supported root representation gives partial/unsupported as appropriate. Positive-dimensional nonlinear remainder is unsupported unless verified finite solutions elsewhere make the combined answer partial. Update existing systems factory and declarations, docs, manifests, fixtures and packed/bundle checks. Run focused exact field, systems, polynomial and isolation regressions and full gate.

**Review record.** The Codex project Architect reviewed `7fe93d7701b8` on
2026-11-30 and approved implementation with the specified folds. Replacing
the selected equation on the zero branch makes progress. Replay uses reverse
composition, partial distinguishes an unknown from a contradiction, and the
univariate gcd and total-root checks establish rational branch coverage. The
exponential path checks the registry's default exp and log semantics.

### E5.4 Resultant elimination for two equations

Add a private resultant strategy to the existing solveSystem dispatcher after affine and triangular strategies decline. Support exactly two exact rational-function equations in two real targets with rational coefficients after exact literal parameter specialization. The mathematical certificate is the Sylvester determinant of their exact cleared numerators. A zero resultant or an unresolved target-dependent parameter coefficient gives typed unsupported. No public resultant or approximate candidate guarantee is added.

- Principles 1, 3, 4, 5, 8. Read both EqualityNodes with the bounded E5.1 exact field reader and retain every original denominator guard. Form the Sylvester coefficient matrix over Z[remaining target] from actual degrees in the eliminated variable, using descending coefficient order. Apply E5.1's signed last-pivot determinant with its existing exact divisions. Handle constant-in-the-eliminated-variable rows via the corresponding determinant of multiplication by that constant; both independent rows are routed to exact univariate intersection/positive-dimensional handling. Reject matrix dimension/degree/resource exhaustion before determinant. Verify formula with p=x²+y²−5, q=x²+2y²−6, eliminating x: Res=(y²−1)². A valid original solution always yields a resultant root, even if the degrees subsequently drop.
- Principles 1, 4, 5, 7. Factor and exhaust the resultant's real zeros using the E5.3 exact rational-root/real-root-count owner and shared meter. Retain a nonrepresentable real root as unresolved, and continue verifying other branches. For each rational result y₀, specialize both ORIGINAL equations with the existing exact substitution machinery. If one specialized numerator is identically zero, use the other one; if both vanish, preserve the unresolved positive-dimensional branch unless original masks prove the specialized branch empty. If a specialized equation is a nonzero constant, reject that branch. Otherwise gcd all nonzero univariate specialized numerators and enumerate roots exactly. At each value pair, verify both original rational operands and all original divisor masks. A known pole rejects just that candidate, and an undecided root or verification gives partial. A pair's certificate is symbolic exact evaluation on the original expressions.
- Principles 1, 3 and 7. Choose the orientation by anonymous exact coefficient and divisor-guard signatures and try the other orientation if the first determinant is identically zero. Preserve the caller's target order in the result and deduplicate exact value tuples. Test two conics with four rational pairs, resultant with a shared factor, no real roots, nonzero constants after degree drops, mixed valid/extraneous roots, one and both specialized rows identically zero, swapped inputs including p=x*y and q=y−1 via the strategy directly, and an irrational/nonrepresentable branch retained as partial. Worked extraneous-root example uses y²*x²+1 and y²*x²+2. At y=0 these specialize to 1=0 and 2=0, proving rejection without assuming a missing polynomial degree.
- Principles 2, 4, 6, 8. Share consumed work, branch and candidate counters with preceding strategies. Preserve earlier complete results and limits. Retain an earlier verified partial when the resultant cannot improve it. No additional solve/analysis group dependency is needed. Results preserve the current SystemResult shape and bounded failures. Update conformance tests, docs, architecture manifest, pack and bundle checks and run targeted system/matrix/polynomial regressions and the full gated chapter commit.

**Review record.** The Codex project Architect reviewed `a41a6c853cf6` on
2026-11-30 and approved implementation with the specified folds. Anonymous
coefficient and mask signatures govern orientation. Both original equations
are replayed after degree drops, and an infinite fiber remains unresolved.
Branch and candidate consumption stays shared through dispatch.

### E5.5 Linear constant-coefficient recurrences

Add solveRecurrence(recurrence, sequence, index, options?) to the existing symbolicjs/systems install. Return a frozen RecurrenceResult with exact value, conditions, index {name, domain: 'integer', from}, free coefficient parameters and verification evidence, or typed unsupported/limit. Use literal exact rational coefficients and the existing result discipline.

- Principles 1, 2, 3, 4, 5, 8. Parse an EqualityNode or equation string. Recognize a declared sequence call only with one index argument n+k for an exactly read nonnegative integer offset k. Replace identical shift calls with fresh internal symbols and use the E5.1 exact field for affine coefficient extraction. Clear only known nonzero constant denominators. Require real rational coefficients. Determine the order from the highest surviving nonzero shift after exact reduction. Recognize forcing P(n)*r^n with one nonzero rational base, including r=1 for polynomial forcing. Decline other forcing, variable-coefficient and nonlinear recurrences. Use the input's integer index n, default from=0, or the first supplied initial integer. When provided, require exactly k consecutive keys and exact rational values. Forcing at all n>=from is well-defined. Verify constructed vs parsed inputs, names, exact large/small literals and rejected shifts.
- Principles 1, 4, 5, 7. Factor the cleared characteristic polynomial with E2 using exact multiplicity. Rational nonzero roots r of multiplicity m contribute (n−from)^j*r^(n−from), j<m. Reconstruct the signed characteristic polynomial from the factors and multiplicities. If the characteristic has a zero root, decline when the available basis cannot represent the transient. In the irreducible quadratic order-two case use exact discriminant data. For positive discriminant use the Binet roots and exact Q(sqrt(discriminant)) arithmetic for initial coefficients and first-term checks. For negative discriminant use alpha+i*beta, beta>0, and real rho^t*cos(t*theta), rho^t*sin(t*theta) with rho=sqrt(alpha²+beta²), theta=acos(alpha/rho). Verify rho*cos(theta)=alpha and rho*sin(theta)=beta by exact principal-branch identities, not approximate trigonometric equality. Other factor patterns decline with an explicit unsupported reason. The exact nonzero-root confluent Vandermonde theorem establishes basis independence for the rational case, with first-term checks using the emitted index shift. The first order-two complex case is a(n+2)=-a(n) with rho=1 and theta=acos(0). Verify Fibonacci for initial 0,1, a rational repeated root, a zero-root transient and a complex pair.
- Principles 1, 4, 5, 8. For forcing P(n)r^n, let m be r's exact multiplicity in the homogeneous polynomial, 0 if it is not a root. Solve exactly for a polynomial Q of degree <=deg P in n, with particular term n^m*Q(n)*r^n. Build the coefficient matrix from the identity L(r^n*W(n))=r^n*sum c_j*r^j*W(n+j) and solve with the existing E5.2 affine machinery or its exact witnessed matrix kernel under the caller's work counter. Verify the polynomial residual exactly. Worked example a(n+1)=2a(n)+2^n has r=2, m=1 and particular n*2^n/2. Also pin nonresonant constant forcing and n*2^n forcing.
- Principles 1, 2, 3, 6, 7 and 8. Without initial values allocate deterministic hygienic coefficient names C0 etc. With initial values subtract the exact particular values and solve the k-term basis system with the shared exact matrix work budget, or verify the closed order-two formulas over the same exact quadratic arithmetic. Exact validation of those k values plus the homogeneous root and forced polynomial certificates establishes the sequence by uniqueness. Bound order, nodes, degree, integer powers and work, including checking initial data and reconstructing output. Report limits and distinguish unsupported root, forcing and initial verification. Add the factory and result/types to the existing systems/full install, docs, fixtures, manifests and consumer/bundle checks. Run targeted recurrence, systems, algebra, root and factory checks and the full commit gate.

**Review record.** The Codex project Architect reviewed `854c8dcf9b97` on
2026-11-30 and approved implementation with the specified folds. Original shift
arguments must be total affine shifts, initial keys are canonical consecutive safe
integers, root factors reconstruct the characteristic polynomial, and emitted
quadratic bases use certified principal semantics. Forcing uses the original
index, while homogeneous basis functions start at the first initial index.

## Verification and release

- Every chapter passed the full gate. The 0.12.0 packed install was checked with MathJS 15.3.0.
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
