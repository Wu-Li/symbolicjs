# MathJS-native symbolic-layer migration baseline

The architecture migration starts from commit
`f37f1636689c382cc514d29cc168d0aa010baee7` and package version `0.5.3`.
Production solver behavior at that commit is the compatibility baseline while the
shared symbolic layer is built underneath it.

## Chapter status

| Chapter | Status |
|---|---|
| 0 — baseline and migration harness | Complete |
| 1 — MathJS integration substrate and operation context | Complete |
| 2 — assumptions, domains, predicates, and definedness | Complete |
| 3 — structural identity, ordering, fingerprints, and cost | Complete |
| 4 — canonicalization engine | Complete |
| 5 — structural algebra analysis and transient views | Complete |
| 6 — typed pattern matching with semantic predicates | Complete |
| 7 — transformation rules and bounded strategies | Complete |
| 8 — expression equivalence and general verification | Complete (released in 0.6.0) |
| 9 — kernel facade, shared verification, and parametric infrastructure | Complete |
| 10 — polynomial and rational handling (10a, 10b) | Complete |
| 11 — single-occurrence isolation as rewrite strategies | Complete (run before Chapter 10) |
| 12 — trigonometric and compound normalization | Complete |
| 13 — solver-strategy registry | Complete (ends the new-family freeze) |
| 14 — public API consolidation, packaging, documentation | In progress (awaiting maintainer decisions) |

## Scope freeze

Chapters 0 through 13 restructure existing capabilities. They must not add new
equation families merely to demonstrate the infrastructure. New equation classes
resume, as registered solver strategies, after the Chapter 13 integration gate
passes. Chapter 14 (public stabilization) may proceed in parallel with them.

Remaining execution order: 9, 11, 10a, 10b, 12, 13, 14. Chapter numbers are kept
stable for the module map and branch names, so Chapter 11 runs before Chapter 10.

## Impact map

Chapter 0 changes test support, measurement scripts, and documentation only. It does
not alter `src/` production algorithms or public exports. Chapter 1 adds the
instance-local symbolic substrate and adapts legacy solver budgets, without changing
solver algorithms or dispatch. Chapter 2 adds the immutable assumptions,
domain, predicate, definedness, and semantic-inference layer while preserving
the existing solver contracts through compatibility adapters. Chapter 3
centralizes lossless structural identity, deterministic ordering, fingerprints,
and syntax-aware expression cost. Chapter 4 adds bounded, idempotent,
assumption-aware canonicalization profiles over MathJS nodes and routes the legacy
canonical-key facade through the shared canonical structural identity. Chapter 5
adds shared dependency analysis and deterministic sum, product, power, affine,
linear, sparse-polynomial, and rational-function views, then adapts existing
polynomial and compound-trigonometric recognizers to consume those services. Chapter 6
adds typed structural patterns, semantic guards, immutable bindings, deterministic
ordered matching, and bounded associative/commutative matching through
`math.symbolic.match()`. Chapter 7 adds typed rewrite rules, bounded traversal and
search strategies, requirement-preserving traces, deterministic cost selection,
reusable foundational and compound-trigonometric rule packs, and the supported
`math.symbolic.rewriteExpression()` convenience entry point over
`math.symbolic.rewrite`. Chapter 8 adds conservative staged equivalence through
`math.symbolic.equivalent()` and shared substitution verification through
`math.symbolic.verifySubstitution()`. Solver candidate verification
(`SymbolicKernel.verify()`) still uses its legacy implementation; rebuilding it on
the shared service is deferred (see `chapter-8.md`).

Affected surfaces:

- public export inventory and public type fixture;
- semantic compatibility fixtures for every `SolveResult` kind;
- package contents because `docs/architecture-migration/` is published;
- benchmark and package-size measurement tooling;
- future chapters, which will maintain the machine-readable module map;
- the configured MathJS instance, which now exposes experimental semantic,
  structural, canonicalization, algebra-analysis, matcher, and rewrite services
  through `math.symbolic`.

Primary risks and regression coverage:

| Risk | Verification |
|---|---|
| Public exports drift unnoticed | The inventory test compares runtime exports and parsed type exports with `public-api.json`. |
| New or removed source modules escape the migration map | The module-map test compares every `src/**/*.ts` file with `module-map.json`. |
| Later migrations preserve result kinds but change meaningful semantics | The semantic summarizer and dual-run harness compare stable, order-independent summaries. |
| Fixtures become invalid or ambiguous | The loader rejects malformed records and duplicate case IDs. |
| Baseline tooling changes package contents unexpectedly | The packed-consumer test remains part of the full gate. |
| Benchmarks become anecdotal | Named measurements and node-count metrics are committed in `baseline-metrics.json`. |
| New symbolic state leaks between MathJS instances | Chapter 1 creates and tests an independent adapter, registry, and operation context per instance. |
| Pattern matching backtracking becomes nondeterministic or unbounded | Chapter 6 canonical ordering and `matchBranches` limits constrain AC matching. |
| Rewrite strategies oscillate or grow without bound | Chapter 7 visited fingerprints and explicit step, branch, state, frontier, matcher, and node-growth limits constrain execution. |
| Symbolic rewrite API conflicts with MathJS parser transform semantics | Chapter 7 uses `rewriteExpression()` because MathJS reserves a factory result's `transform` function property. |

## Compatibility policy

Compatibility checks are divided deliberately:

- **Exact string contracts** cover syntax owned by SymbolicJS, currently the
  canonical `=:=` equation rendering. These cases are listed explicitly in the
  migration fixture.
- **Semantic contracts** cover solver results. Solution and family ordering is
  ignored; the comparison preserves result kind, target, completeness, scope,
  counts, condition kinds, exactness, verification status, multiplicity, and typed
  failure reasons.
- **Presentation is not semantics.** Algebraically equivalent expression strings
  are not frozen as a broad contract. Structural and semantic equivalence become
  stronger in Chapters 3 and 8.

## Baseline artifacts

- `public-api.json`: every public value and type export at the baseline.
- `module-map.json`: every current production module and its intended destination.
- `baseline-metrics.json`: packed size, built JavaScript bytes, selected timing
  measurements, and peak output-node counts.
- `test/fixtures/architecture-migration-baseline.json`: representative compatibility
  cases for all public result kinds.
- `mathjs-api-boundary.md`: direct MathJS dependencies permitted for the new core.
- `chapter-1.md`: Chapter 1 impact map and focused verification scope.
- `chapter-2.md`: Chapter 2 semantic contracts, risks, and focused gate.
- `chapter-3.md`: Chapter 3 structural identity, ordering, cost, and test scope.
- `chapter-4.md`: Chapter 4 canonicalization contracts, safety boundaries, and test scope.
- `chapter-5.md`: Chapter 5 algebra analysis, transient-view contracts, adapters, and test scope.
- `chapter-6.md`: Chapter 6 typed matcher contracts, branch limits, and focused verification scope.
- `chapter-7.md`: Chapter 7 rewrite contracts, strategy limits, rule packs, and successful verification record.
- `chapter-8.md`: Chapter 8 equivalence and verification contracts, risks, and full-gate verification record.
- `chapter-9.md`: Chapter 9 shared verification migration, divergence inventory, findings, and remaining work.
- `chapter-10.md`: Chapter 10 polynomial migration: shared representation, parity record, and module separation.
- `chapter-11.md`: Chapter 11 isolation rule pack, bounded search, and parity record.
- `chapter-12.md`: Chapter 12 trigonometric migration, parity records, and deliberate limits.
- `chapter-13.md`: Chapter 13 solver-strategy contract, registry, and dispatch parity record.
- `chapter-14.md`: Chapter 14 completed consolidation work and the decisions it awaits.

Regenerate measurements after a build with:

```sh
npm run measure:architecture-baseline -- docs/architecture-migration/baseline-metrics.json
```

Measurements are evidence for trend analysis, not exact CI snapshots. Functional
compatibility remains enforced by tests.
