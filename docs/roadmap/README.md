# symbolicjs feature roadmap (after 0.7.0)

**Status.** E1 is complete (0.8.0 prepared on `roadmap`, unpublished). E2 is complete except the optional E2.6b (0.9.0 prepared on `roadmap`, unpublished); E3 (differentiation) is complete (0.10.0 prepared on `roadmap`, unpublished): E3.1a (facets and engine), E3.1b (formal `Derivative`, tidy step and public `differentiate`), E3.2 (higher-order, mixed and implicit derivatives) and E3.3 (vector calculus). E4 is complete (0.11.0 prepared on `roadmap`, unpublished). E5 is complete (0.12.0 prepared on `roadmap`, unpublished). E6 is complete (0.13.0 prepared on `roadmap`, unpublished). E2 work done: E2.1 (univariate core), E2.2 (square-free factorization and rational roots in the solver) and E2.2b (exact cubic and quartic branches), E2.7a (real-root isolation) and E2.7b (root enclosures) and E2.3 (factorization modulo p) and E2.4 (factorization over the rationals: internal core and solver integration) and E2.5 (public `expand`, `factor`, `cancel`, `together`, `apart`) are done; E2.6a (exact multivariate gcd and multivariate `cancel`/`together`) is done; the canonicalizer injection E2.6b is deferred (it is opt-in and no later epic depends on it). E7 is complete (0.14.0 prepared on `roadmap`, unpublished).

## Computational principles review

The seven epics can retain their order. The review changed what each must establish before a caller can rely on its result. The linked chapters own the acceptance cases. [Computational principles](../computational-principles.md)

| Epic | Decision and acceptance evidence | Principles |
|---|---|---|
| [E1](epic-1-assumptions-and-signs.md) | Close all rounded-evaluation proof paths before accepting E1.2a. An underflowed exponential cannot prove zero. | 1, 4, 5 |
| [E2](epic-2-polynomial-algebra.md) | Preserve original denominator holes through rational transformations. Require exact evidence for factors, multiplicities and root counts. | 1, 4, 5 |
| [E3](epic-3-differentiation.md) | Derive each ordered mixed partial unless smoothness justifies reuse. Carry original definedness through simplification. | 1, 3, 5 |
| [E4](epic-4-real-sets-and-inequalities.md) | Certify the sign partition and compare endpoints exactly or with certified enclosures. Take complements within the original domain. | 1, 4, 5 |
| [E5](epic-5-systems-and-recurrences.md) | Prove both bounds on rank and account for specialized equations that vanish identically. Permute equations and check the solution set. | 1, 3, 7 |
| [E6](epic-6-series-and-limits.md) | Decide limits on points of the actual domain. Establish that the whole expression reaches incompatible limiting values before declaring oscillation. | 1, 5, 7 |
| [E7](epic-7-integration.md) | Establish convergence on each improper piece before summation. Keep numerical error estimates and convergence diagnostics visible. | 1, 4, 5, 7 |

### Review record

On 2026-11-28 the project `architect` reviewed the proposed changes against
`a7bc2dc`. Claude Code (Opus, high) returned **revise** for charter-alignment A.
The amendments bring all rounded predicate judgments into the E1 gate before
E1.2a acceptance, require an exact gcd certificate in E2, and correct the E6
damped limit to its offset. The E2–E7 chapters incorporate the review.

A fresh Codex `architect` reviewed charter-alignment B (README `fcd9cc4e360b`,
E1 `c4f7a3cb583d`, SHA-256 prefixes). Its verdict was **revise, then proceed**
after clarifying the evidence for named constants and making the placement table
explicit. Both amendments are incorporated. The table governs the E3 differentiation
group, E4 core sets and inequality comparators, E4 analysis operations, E5 systems
and matrix operations, and E6–E7 analysis operations. E2's shared result includes
`excluded?`. An E7 estimate covering every piece can report `converged: false`
when the budget runs out. E1’s predicate correction was the first implementation gate.

## How the features were chosen

The targets are 15 rows of the survey in [`docs/mathematics-software.md`](../mathematics-software.md).
They were chosen with the architect for fit with a MathJS-native symbolic layer and
for one of three reasons:

- **Ease:** little new machinery is needed.
- **Natural extension:** an existing tool already does most of the work.
- **Enabler:** many later rows depend on it.

| # | Survey row (current score → best compared tool) | Reason | Epic |
|---|---|---|---|
| 1 | Powers, radicals, logarithms and exact simplification (3 → 4) | Extension | E1 |
| 2 | Elementary algebra, expression simplification and scalar equations (3 → 4) | Extension | E1 |
| 3 | Exact univariate polynomial arithmetic and factorization over the rationals (2 → 5) | Enabler | E2 |
| 4 | Polynomial expansion, factoring and rational expressions (3 → 4) | Extension | E2 |
| 5 | Symbolic differentiation and partial derivatives (3 → 5) | Enabler | E3 |
| 6 | Gradients, Jacobians and vector calculus (2 → 4) | Ease | E3 |
| 7 | Solving elementary inequalities and describing solution sets (1 → 4) | Enabler | E4 |
| 8 | Extrema, monotonicity and convexity of real functions (2 → 4) | Extension | E4 |
| 9 | Systems of elementary algebraic equations (2 → 4) | Extension | E5 |
| 10 | Exact elimination over rational fields (1 → 5; finite fields excluded) | Ease | E5 |
| 11 | Difference equations (1 → 4; linear constant-coefficient only) | Ease | E5 |
| 12 | Taylor and asymptotic expansions (1 → 4) | Enabler | E6 |
| 13 | Limits, continuity and singularities of real functions (1 → 4) | Enabler | E6 |
| 14 | Antiderivatives and symbolic definite integrals (– → 4; heuristic integration with explicit verification status) | Goal | E7 |
| 15 | Numerical definite integration and quadrature (1 → 4) | Ease | E7 |

"Vector spaces, bases, kernels and images" (rank, nullspace) uses the elimination work in row 10 and needs its own rank and basis checks.

## Epics

| Epic | Rows | Depends on | Plan |
|---|---|---|---|
| E1 Assumptions, sign reasoning and simplification under assumptions | 1, 2 | none | [epic-1](epic-1-assumptions-and-signs.md) |
| E2 Exact polynomial algebra over the rationals | 3, 4 | E1.4 for public results (internal arithmetic can start independently) | [epic-2](epic-2-polynomial-algebra.md) |
| E3 Differentiation | 5, 6 | E1 | [epic-3](epic-3-differentiation.md) |
| E4 Real solution sets, inequalities and extrema | 7, 8 | E1, E2, E3 | [epic-4](epic-4-real-sets-and-inequalities.md) |
| E5 Systems, exact elimination and recurrences | 9, 10, 11 | E2 | [epic-5](epic-5-systems-and-recurrences.md) |
| E6 Series and limits | 12, 13 | E2, E3, E4 | [epic-6](epic-6-series-and-limits.md) |
| E7 Integration | 14, 15 | E2, E3, E4, E6 | [epic-7](epic-7-integration.md) |

## Rules every epic follows

- **Shared result discipline:** every operation returns typed, frozen, discriminated
  results, verified independently where possible, under deterministic budgets, and
  honours the `conditions: 'generic' | 'all'` option.
  - Results that depend on parameters use the 0.7 record (`{value, conditions}`,
    `assumed`, `excluded`).
  - Expression-valued operations (`refine`, the E2 algebra operations, E3
    derivatives, E6 series) share one `ExpressionResult` type:
    `{kind: 'expression', value, conditions, assumed?, excluded?, steps?} | unsupported | limit`.
    `excluded` is present only in `'all'` mode. Matrices and vectors are MathJS
    `ArrayNode` values.
  - Value-level `Piecewise` or `ConditionalExpression` nodes are added only when a
    chapter shows a result the record cannot express.
- **Conformance across epics.** Exercise an independent known answer and a
  semantics-preserving transformation. Compare conditions, completeness and
  failure reasons as well as values. Examples include capture-free renaming,
  permuting equations, and using the full install or an equivalent group. For
  serializable inputs and results, check revival with the same MathJS configuration
  (principles 2–5).
- **Effects, caches and limits.** Check input immutability and retry after a
  limit. For reused work, compare a fresh run with the same final bindings,
  registry, options and starting budget, including after changing a semantic
  input. Diagnostics must preserve results. Test exhaustion without accepting a
  truncated enumeration as complete. Sampled comparisons and old snapshots can
  expose disagreements. Exact answers and complete coverage need independent
  justification (principles 1, 6–8).
- **One owner for function facts:** sign and range, monotonicity, derivative, series
  and antiderivative are facets of the function registry (`src/core/registry.ts`).
  Opaque or unknown functions are declined, never guessed.
- **New result kinds stay separate:** `RealSet`, system, series and limit results
  are their own discriminated unions, not new members of `SolveResult`, so existing
  exhaustive switches do not break.
- **Packaging:** each epic's operations get an install group and subpath, pass the
  bundle check, and update `public-api.json`, the conformance fixtures,
  `docs/api.md` and the CHANGELOG. `math.symbolic` stays experimental.
- **Naming:** public names must not collide with MathJS. `derivative`, `diff`,
  `simplify`, `rationalize`, `gcd`, `det`, `inv`, `sign` and `lsolve` are taken. Each
  epic plan fixes its names, and a test imports every group into `create(all)`.
  `importDependencies` skips only names it installed itself, and throws on any other
  collision (fixed in E1.0). Before each release, the collision test runs against
  the latest MathJS 15.x.
- **Process:**
  - Each chapter is one commit on the `roadmap` branch, through the full
    `npm run check` gate. Commits on `main` publish to npm, so none are made there.
  - Apply the architect triggers in the repository instructions to every plan,
    material amendment and proposed roadmap entry, including chapter designs.
  - Each epic ends as a 0.x minor release prepared on the branch.

## Result unions

Results carry an explicit kind and applicable conditions. A limit carries the
exhausted work kind, and an unsupported result identifies the missing capability.

| Union | Kinds and defining fields |
|---|---|
| `SolveResult` | `finite` solutions, `parametric` families, `identity`, `contradiction`, `partial`, `unsupported`, `limit` |
| `ExpressionResult` | `expression` with a value, conditions and optional assumed, excluded or steps, plus `unsupported` and `limit` |
| `SetResult` and `InequalityResult` | `set` with a `RealSet`, `partial` with certified inside and undecided sets, `unsupported`, `limit` |
| `CriticalPointsResult` | `points` with exact points and stationary intervals, `partial` with unresolved stationarity and incomplete classification, `unsupported`, `limit` |
| `MatrixResult`, `RrefResult`, `RankResult` | `expression` or an integer `value`, `partial` with a rank lower bound and unresolved conditions, `unsupported`, `limit` |
| `SystemResult` | `finite` solutions, `parametric` real families, `identity`, `contradiction`, `partial`, `unsupported`, `limit` |
| `RecurrenceResult` | `closed-form` with verified value, integer index and any real parameters, `unsupported`, `limit` |
| `SeriesResult` | `expression` with exact coefficients, local coordinate metadata and remainder order, `unsupported`, `limit` |
| `LimitValueResult` | `value`, signed `infinite`, proved `does-not-exist`, `unsupported`, `limit`, with direction and applicable conditions |
| `IntervalsResult` | `intervals` with certified monotonicity or curvature intervals, `partial` with an unresolved region, `unsupported`, `limit` |

## Explicitly excluded

- Sequences, infinite series and convergence (needs Gosper/Zeilberger summation;
  revisit after E7).
- Gröbner bases and general multivariate polynomial systems.
- Finite fields as a public feature (mod-p arithmetic stays internal to E2).
- Risch integration, RootSum, and algebraic numbers beyond radicals.
- Gruntz limits.
- Complex residues and contour integrals.
- Trig-identity simplification beyond the existing rule packs.
- Graphing and plotting.
- Numeric linear algebra, ODE solvers, optimization and statistics, which MathJS
  already covers.
- Logic, combinatorics, number theory and geometry.

## Final-review follow-ups (apply when each epic starts)

1. **Fold each epic's binding *Review decisions* into its chapter text** before
   implementing it, and delete the superseded text. Mandatory at every epic start.
2. **Install-group graph.** This table governs placement for every epic. Record bundle budgets before adding each group.

   | Group | Contents | Depends on |
   |---|---|---|
   | `core` | `RealSet`, `refine`, `ExpressionResult`, `math.symbolic` | none |
   | `solve` and `solvers/*` | as today | `core` |
   | `algebra` | E2, plus the E5 matrix functions | `core` |
   | `inequalities` | E4.1 algebraic and transcendental comparators, E4.2–E4.4 | `algebra` (through E4.4) |
   | `systems` | E5 `solveSystem` and `solveRecurrence` | `solve`, `algebra` |
   | `calculus` | E3 differentiation only | `core` |
   | `analysis` | E4.5–E4.6, E6, E7 | `calculus`, `inequalities`, `algebra` via inequalities, isolated trigonometric solver for E4.5 |

   `calculus` and `analysis` are split so a derivatives-only user does not pull in
   `inequalities` and `algebra`.
3. **E4 gets a dedicated certified-comparator chapter** (interval enclosures with
   directed rounding and precision escalation). E4.1 is split into: the rational
   `RealSet`, then the algebraic comparator, then the certified comparator.
4. **Further chapter splits:**
   - E2.4: Hensel and recombination, then solver integration;
   - E2.6: the gcd, then the canonicalizer injection;
   - E3.1: facets and operator rules, then the `Derivative` node, the tidy step and
     the install group;
   - E6.4: one-sided and domain limits, composition and extended reals, then growth
     dominance and oscillation;
   - E7.5: exceptional points and summation, then divergence and parameter cases.
5. **E6 end limits from the range facet** apply only to functions that are strictly
   monotone and continuous on an interval domain (`exp`, `atan`, `log`). Others
   (`cosh`, `abs`, `sin`) need an end-behaviour facet or give `unsupported`.
6. **Inverses:** at E4's start, add a registry `inverse` facet that the isolation
   rules read (the trigonometric inverses already live in `CircularSemantics`), or
   record the rule pack as a deliberate exception.
7. **A glossary of result unions** in this README, listing every union's kinds and
   common fields.
   - Align the scalar kinds: `LimitValueResult` uses `'value'` and exact integrals
     use `'expression'`.
   - `ExcludedCase` gains an optional `specialization` field (`MathNode` or
     `EqualityNode`) for E5 systems and E7 integrands.
8. **Release mechanics:**
   - An epic's 0.x release is prepared by setting the version by hand on the
     branch; non-main commits do not bump it.
   - Nothing is published until the maintainer merges to `main`.
   - Consumers (Spoke) stay on 0.7 until then.
