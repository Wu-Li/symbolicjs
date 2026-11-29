# symbolicjs feature roadmap (after 0.7.0)

**Status:** planned, reviewed by the architect (per-epic reviews plus a final review). Epic 1 is next.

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
| 14 | Antiderivatives and symbolic definite integrals (– → 4; heuristic integration, every result verified) | Goal | E7 |
| 15 | Numerical definite integration and quadrature (1 → 4) | Ease | E7 |

"Vector spaces, bases, kernels and images" (rank, nullspace) comes with row 10 at no
extra cost.

## Epics

| Epic | Rows | Depends on | Plan |
|---|---|---|---|
| E1 Assumptions, sign reasoning and simplification under assumptions | 1, 2 | none | [epic-1](epic-1-assumptions-and-signs.md) |
| E2 Exact polynomial algebra over the rationals | 3, 4 | none (runs after E1) | [epic-2](epic-2-polynomial-algebra.md) |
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
  - Each epic is planned and reviewed by the architect before implementation.
  - Each epic ends as a 0.x minor release prepared on the branch.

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
2. **Install-group graph**, recorded with bundle budgets before E3 creates it:

   | Group | Contents | Depends on |
   |---|---|---|
   | `core` | `RealSet`, `refine`, `ExpressionResult`, `math.symbolic` | none |
   | `solve` and `solvers/*` | as today | `core` |
   | `algebra` | E2, plus the E5 matrix functions | `core` |
   | `inequalities` | E4.2–E4.4 | `solve`, `algebra` |
   | `systems` | E5 | `solve`, `algebra` |
   | `calculus` | E3 differentiation only | `core` |
   | `analysis` | E4.5–E4.6, E6, E7 | `calculus`, `inequalities`, `algebra` |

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
