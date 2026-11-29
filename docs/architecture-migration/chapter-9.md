# Chapter 9 — Kernel facade, shared verification, and parametric infrastructure

## Status

Complete on `roadmap`. Slice 1 moved candidate verification onto the shared service
and completed the Chapter 8 equivalence deferrals it depended on; slice 2 moved
substitution, number conversion, and parametric families onto shared services and
added certificates and stage traces to equivalence.

## Slice 1: shared candidate verification

### Impact map

`SymbolicKernel.verify()` is called by isolation (twice), the polynomial solver,
parametric-family verification, and the bounded numeric fallback. It now delegates to
`math.symbolic.verifySubstitution()`, so every solver's candidate acceptance flows
through the shared service. Supporting changes:

- `VerificationEngine` accepts caller requirements (normalized; disproven or
  inconsistent sets reject the candidate), skips numeric samples that violate them,
  samples symbols that appear only in requirements, supports a `legacy-solver`
  definedness policy, and refuses an equivalence proof whose requirements are
  disproven.
- `MathAdapter.evaluate()` rebuilds nodes through the instance JSON replacer and
  reviver instead of serializing to source text (see findings). The MathJS
  dependency boundary swaps `evaluate` for `replacer`, which is also needed for
  `bigint`-configured instances.
- `EquivalenceEngine` gains the deferred **normalized-difference** stage: maximal
  non-polynomial subexpressions become independent indeterminates and `left − right`
  must be the zero polynomial. Each atom carries a `finite` requirement.
- Exact arithmetic for symbolic decisions: `exact-rational.ts` and `exact-value.ts`
  replace tolerance-based `equal()` in coefficient and identity tests, and the
  semantic engine judges constant arithmetic exactly.
- Canonicalization gains `remove-division-by-one` (conditional, scalar requirement).
- Isolation records inverse steps that exclude a degenerate case (`c*x = o` with
  `c = 0`; `l/x = o` with `o = 0`). A result depending on one is `partial`
  regardless of proof strength, matching the polynomial solver's policy for
  symbolic-coefficient roots.
- `SymbolicKernel.normalizeConditions()` deduplicates by structural predicate key,
  and `canonicalKey()` keys constants exactly (legacy `number:` format whenever the
  exact value is a float).
- Performance: per-operation structural-key memoization, generator lookup fast
  paths, cached predicate expression keys, and numeric verification of closed
  constant candidates.

### Divergence inventory

Every `verify()` call across the test suite was run through both verifiers. After the
fixes above, no call was rejected or downgraded by the shared verifier; 164 calls were
upgraded from `inconclusive` to `proven`, each independently checked with 20 random
residual evaluations (3,280 evaluations, no counterexample).

Solver-level differences across all permanent fixtures, enforced by
`test/verification-parity.spec.ts`:

| Equation | Change | Assessment |
|---|---|---|
| `a*x = b` | verification inconclusive → proven | Still `partial`: the `a = 0` case is excluded |
| `a*x + b*x = c` | inconclusive → proven | Still `partial`: the `a + b = 0` case is excluded |
| `a/x = b` | inconclusive → proven | Still `partial`: the `b = 0` case is excluded |
| `x/a = b` | `partial` → `finite` | Correct: `a = 0` makes the equation undefined |
| `(x-a)^3 = 0` | `partial` → `finite` | Correct: `x = a` is complete and unconditional |
| `(x³−6x²+11x−6)/a = 0` | exact roots inconclusive → proven | Approximate numeric root stays inconclusive |

Since 0.7 these "Still `partial`" rows describe the `conditions: 'all'` view (reason
`degenerate-case-excluded`). In the default generic view, `a*x = b`, `a*x + b*x = c`
and `a/x = b` are `finite`, with the excluded case disclosed in `assumed`; see
`docs/api.md`, *Conditions and generic solutions*.

### Findings

Fixed in this slice:

- **Lossy evaluation.** Shared evaluation serialized nodes with
  `toString({parenthesis: 'all'})` and re-parsed them. MathJS prints
  `ConstantNode(-3) ^ 2` as `-3 ^ 2` (which re-parses as `-(3 ^ 2)`), complex
  constants without parentheses, and fraction exponents as `x ^ 1/3`. This caused 122
  false rejections in the divergence run.
- **Tolerance-based symbolic equality.** Polynomial views and canonicalization
  compared constants with MathJS `equal()` (relative tolerance 1e-12, absolute
  1e-15), so `math.symbolic.equivalent('x + 1e-17', 'x')` was "proven" in conditional
  mode.
- **Float-dependent identity decisions.** `-1 + 1/3 + 1/3 + 1/3` evaluates to
  `-5.55e-17`, so true identities depended on evaluation order.
- **Inexact BigNumber root folding.** Canonicalization folded `sqrt(2)` to a
  64-digit decimal in BigNumber mode because the rounded root squares back to
  exactly 2 at that precision. Root exactness is now confirmed in exact rational
  arithmetic.
- **Quadratic structural-key encoding** in canonicalization (re-encoding every
  subtree on every rewrite step).
- The Chapter 8 record's claim that sampled counterexamples reject candidates applies
  to the verifier's own sampling; the equivalence engine has no counterexample stage.

Deferred to Chapter 10a (legacy polynomial code):

- Solver output whose `toString()` does not round-trip: roots such as
  `(--5 - sqrt(-5 ^ 2 - 4 * 6)) / 2` evaluate correctly as nodes but re-parse to
  `2.5 - 3.5i`. Negative constants must be built so they print safely.
- `x^2 + 1e-17*x = 0` returns only the root `0` (the private coefficient arithmetic
  drops the tiny coefficient).

Known conservative gaps (sound, not complete):

- Strict mode applies no scalar identities (`-(-a)`, `a * 1`, `a / 1`), by design.
- `1 + a^2 ≠ 0` is not proven over the reals, so `(1 + a^2)*x = b` stays `partial`.
- Constant candidates are still verified numerically with the solver tolerance (the
  legacy contract that approximate roots rely on).

### Performance

| Benchmark | Before | After |
|---|---|---|
| elementary-corpus (50 iterations) | 903 ms | 626 ms |
| isolated-trigonometric (100) | 1,204 ms | 1,504 ms |
| quartic-construction (50) | 720 ms | 678 ms |

### Regression risks and verification

| Risk | Verification |
|---|---|
| Shared verification changes solver results | `verification-parity.spec.ts` dual-runs every permanent fixture against a frozen legacy verifier and pins the inventory above |
| A stronger proof makes an incomplete result look complete | Degenerate-exclusion tests in `isolate.spec.ts` |
| Floating-point rounding creates a proof | `exact-arithmetic.spec.ts` and the rounding tests in `equivalence.spec.ts` |
| Non-finite atoms produce bogus identities | Atom finiteness requirement tests; the verifier refuses disproven proof requirements |
| Evaluation diverges from the configured instance | Lossless and BigNumber evaluation tests |
| Memoized keys go stale | Keys are scoped to one operation; mutation-across-operations test |
| Verification is slower | Benchmarks and the full gate's property-test timeouts |

## Slice 2: shared substitution, parametric families, and equivalence completion

### Impact map

- `src/core/substitution.ts`: immutable simultaneous substitution that never
  rewrites function names. Used by the kernel facade, the verifier, and parametric
  families.
- `src/core/scalar.ts`: the explicit approximation boundary for numeric evidence.
  Replaces the private finite-number helpers in the kernel, verifier, parametric
  engine, and numeric search. Fraction values now convert through `valueOf()`.
- `src/parametric.ts`:
  - hygienic renaming: canonical parameter names avoid every free symbol of the
    family, not only caller-supplied symbols;
  - evaluation through the configured instance's lossless evaluator;
  - family keys with explicit parameter binding identity (canonical names and
    domains in order);
  - deduplication of families proven equivalent under the same binding and
    conditions.
- `src/core/equivalence.ts`:
  - an ordered stage list;
  - a rational fallback in the difference stage (the plan's ratio check);
  - caller-registered construction certificates as a final stage;
  - a per-stage trace when diagnostics are enabled.
- Public types: `EquivalenceCertificate`, `EquivalenceStage`,
  `EquivalenceStageRecord`, and `VerificationDefinednessPolicy` are exported
  (additive). The MathJS dependency boundary swaps `evaluate` for `replacer`.

### Findings

- **Capture in alpha-renaming.** `canonicalizeParametricFamilies([_k0 + pi*k])`
  without `usedSymbols` renamed `k` to `_k0`, producing `_k0 + pi*_k0` and changing
  the family. The solvers were unaffected because they pass their used symbols.
- **Function names substituted.** `instantiateFamily` of `f(2) + f` with `f = 3`
  produced `3(2) + 3`.
- **Equivalent families not merged.** `(2k + 1)·pi` and `2·pi·n + pi` were kept as
  two families.

### Decisions

- Numeric search keeps compiled evaluation for its per-sample condition checks.
  They run on every sample of the hot loop and apply numeric-evidence tolerance
  margins, which is a different contract from symbolic predicate judgments. Its
  definedness already comes from the shared analyzer, and its value conversion now
  uses the shared boundary.
- `SymbolicKernel.simplify()` still delegates to MathJS `simplifyCore`. It is
  presentation for solver output, not SymbolicJS reasoning. Replacing it would
  change printed results and belongs with the solver migrations in Chapters 10–12.
- Construction certificates are trusted by design. A certificate asserts a proof,
  so only callers that construct the identity should supply one.

## Exit gate

- All shared symbolic operations used by existing code flow through the core:
  substitution, definedness, condition normalization, canonical keys, number
  conversion, evaluation, and candidate verification.
- The kernel facade contains no independent reasoning. Its remaining logic is
  input validation, adaptation between legacy `Condition` and predicates, and the
  legacy key format.
- The deferred Chapter 8 deliverables are complete: normalized difference (with the
  rational/ratio form), registered certificates, and proof/trace hooks.
- No export was removed; all public methods keep their signatures.

Verified with the full `npm run check` gate through the pre-commit hook.
