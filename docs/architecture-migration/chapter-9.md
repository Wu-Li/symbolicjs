# Chapter 9 — Kernel facade, shared verification, and parametric infrastructure

## Status

In progress on `roadmap`. Slice 1 (shared candidate verification and the Chapter 8
deferrals it depends on) is complete. Parametric-family migration is next.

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

## Remaining Chapter 9 work

- Equivalence: registered construction/proof certificates and proof/trace hooks.
- Shared substitution and number conversion in the kernel facade.
- Parametric families: hygienic alpha-renaming, substitution, canonicalization,
  deduplication, and materialization over shared services; replace `toString()`
  family keys with canonical fingerprints and explicit parameter binding identity.
