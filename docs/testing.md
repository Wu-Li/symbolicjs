# Test and mutation review

The test strategy uses independent invariants, not agreement with one solver
implementation. Exact candidates are substituted into the original equation;
numeric candidates use scaled residuals; periodic families are instantiated at
negative, zero, and positive integer parameters; and known-factor polynomials are
generated from their roots.

## Mutation-sensitive guards

The following deliberate fault classes are paired with tests that distinguish the
correct behavior. They are reviewed whenever the corresponding solver changes.

| Deliberate fault | Test that fails |
|---|---|
| Admit a perturbed non-root | `hardening.spec.ts` candidate-verification control |
| Remove circular/inverse range checks | hardening and trigonometric out-of-range cases |
| Accept a rational or tangent singularity | `numeric-solve.spec.ts` singularity cases and hardening discontinuity control |
| Mark adaptive interval search complete | numeric-search contract and hardening completeness assertions |
| Drop symbolic leading-coefficient conditions | symbolic cubic/quartic and complex quadratic condition tests |
| Collapse repeated numeric roots without multiplicity | numeric-polynomial and complex repeated-root tests |
| Ignore open interval endpoints | numeric-search endpoint test |
| Let one solve-for-all target share another target's state | solve-for-all limit and dispatcher concurrency tests |
| Reorder dispatcher stages ahead of exact rules | dispatcher precedence snapshots |
| Omit a result or limit classification | hardening result-union and solver-budget tables |

## Permanent suites

- `test/fixtures/baseline.json` freezes the initial public behavior.
- `test/fixtures/conformance.json` catalogs current support by mathematical class.
- Seeded `fast-check` properties cover parsing, affine/rational transformations,
  trigonometric reconstruction, polynomial roots, and complex degree accounting.
- Adversarial tests cover deep trees, branch growth, huge parameter intervals,
  high degree, invalid domains, and discontinuity-heavy search.
- `scripts/benchmark.mjs` names latency regression groups.
- `scripts/verify-pack.mjs` installs the tarball in a temporary ESM consumer,
  checks the runtime and TypeScript entry points, and reports the sizes of
  `dist`, the unpacked package, and the download. Contributor plans, the roadmap,
  and the software survey are available in the repository.
- `scripts/verify-release.mjs` checks version metadata, the local hook setup, and
  the publish workflow's invariants.

## Solver regression corpora

`solver-regression.spec.ts` records the output of each solver migrated in
Chapters 9–13 over a checked-in corpus (`test/fixtures/*-parity.json` and the
permanent fixtures). The recorded output lives in
`test/__snapshots__/regression/`:

| Snapshot | Records |
|---|---|
| `verification.txt` | solver results over the permanent fixtures |
| `isolation.txt` | single-occurrence isolation, including printed values and conditions |
| `polynomial.txt` | polynomial semantics and numeric values; printed values must also re-parse to the same value |
| `trigonometric.txt` | isolated trig semantics, family values, and condition kinds |
| `compound-trigonometric.txt` | compound trig semantics, family values, and condition kinds |
| `dispatch.txt` | result semantics and dispatch traces under four option sets |

During the migration each corpus was dual-run against a frozen copy of the
previous implementation; the frozen copies were retired once every chapter
landed, and the snapshots hold the verified output. Any change fails the suite.
For an intended change, run `npx vitest run test/solver-regression.spec.ts -u`
and review the snapshot diff in the commit.

## Bundle check

`scripts/verify-bundle.mjs` (`npm run test:bundle`, part of `npm run check`)
bundles each install group from `dist/` with esbuild, MathJS external, minified
and tree-shaken. It fails when a group pulls in another group's modules or
exceeds its size budget, and prints the sizes.

The parse-only case installs `parseEquationDependencies` from the package root
and evaluates `x + 1 =:= 3` at two values of `x`. Its 5,000-byte budget catches
loss of the factory purity annotations that let bundlers drop unused install groups.
The published modules themselves use readable esbuild output. TypeScript emits
their declarations, and the package ships maps for both.

Budgets are set about 12% above a recorded measurement and re-baselined only
explicitly, with the reason. Re-baselines so far:

- Chapter 14 (0.7.0): the original budgets.
- E1.2b: sign inference, the proof gate and the registry facets grew `core` by
  12.3 KB (106.6 → 118.9 KB minified). Every group was re-baselined to its new
  measurement plus about 12% (`core` 133 KB, `all` 236 KB).
- E1 close (0.8.0): `refine` and exact radical presentation grew `core` to
  131.9 KB; every group was re-baselined to its measurement plus about 12%
  (`core` 148 KB, `all` 254 KB).
- E2 close (0.9.0): the factorization engine grew `base + polynomial` by 13.0 KB
  (218.9 → 231.9 KB minified), the `algebra` group (153.7 KB) and the multivariate
  gcd lifted `all` to 285.6 KB; budgets are the measurement plus about 1–3%
  (`base + polynomial` 235 KB, `algebra` 157 KB, `all` 289 KB).
- E3.1a: the registry derivative facets grew `core` by 4.0 KB (132.0 → 136.0 KB); `base + polynomial`
  (241 KB), `base + compound-trigonometric` (262 KB), `algebra` (162 KB) and `all` (295 KB) were raised to
  the measurement plus about 2–3%; the other rows keep their budgets.
- E3.1b: the new `calculus` group is 145.0 KB minified (budget 160 KB, about 10% headroom; it excludes the
  base, the solvers and the algebra operation modules, and `core`, `algebra` and the solver rows now exclude the
  calculus modules); `all` grew from about 289 KB to 300.1 KB and its budget moved from 295 KB to 305 KB.
- E3.2: `implicitDerivative`, the ordered derivatives and the openness guard grew `calculus` to 149.5 KB (budget
  stays 160 KB) and `all` to 303.3 KB; only the `all` budget moved, 305 KB to 308 KB (the measured delta plus about 1.5%).
- E3.3: the vector operations grew `calculus` and `all` (`all` 308.2 KB); only the `all` budget moved, 308 KB to
  312 KB (the measured delta plus about 1.3%), and `calculus` stays within its 160 KB budget.
- E4.1b: the new `inequalities` group is 169.7 KB minified (budget 175 KB), `core RealSet` 14.0 KB (budget 14.5 KB; it excludes
  every algebra module and the algebraic endpoint), and `all` grew to 316.7 KB (budget 322 KB).
- E4.1c: the constants module grew the `inequalities` group; the `inequalities` row and `all` budgets were re-baselined (see
  `scripts/verify-bundle.mjs`), and `core RealSet` still excludes every inequalities module.
- E4.2: the registry `domain` facets grew every row that includes the registry (`core` and up) and `domainOf` with the sign chart grew
  `inequalities` and `all`; budgets were re-baselined in `scripts/verify-bundle.mjs`.
- E2.2b: the exact cubic and quartic branches grew `base + polynomial` to
  214.6 KB minified, 557 bytes over its 214 KB budget. Only that budget moved, to
  216 KB, as the E2 risk register anticipated.
- E2.7b: the real-root isolation module joined the polynomial solver, growing
  `base + polynomial` to 218.9 KB, `base + compound-trigonometric` to 238.7 KB and
  `all` to 254.4 KB. Budgets moved to 221 KB, 241 KB and 257 KB (measurement plus
  about 1%, the same small margin as E2.2b); other groups are unchanged.
- Building and canonicalizing a long sum or product once grew every bundle that
  installs `core` by 4.0 KB (`core` 142.2 → 146.2 KB, `all` 539.6 → 543.6 KB).
  Seven budgets grew by 4 KB, keeping their previous headroom rather than the
  "about 12%" above. Measured before → after, and budget old → new:
  `inequalities` 251.0 → 255.0 KB (252 → 256), `systems` 258.6 → 262.6 (260 → 264),
  `algebra` 191.3 → 195.3 (192 → 196), `calculus` 164.0 → 168.0 (165 → 169),
  `base + polynomial` 246.8 → 250.9 (248 → 252),
  `base + compound-trigonometric` 267.5 → 271.6 (269 → 273),
  `all` 539.6 → 543.6 (540 → 544).
- The screen for irrational coefficients (0.15.0, Wu-Li/spoke#1261) grew every
  group that installs the algebra operations by 3.5 KB. Three budgets grew by
  3 KB and two by 4 KB. Measured before → after, and budget old → new: `inequalities`
  255.0 → 258.5 KB (256 → 259), `analysis` 424.5 → 428.0 (425 → 429), `systems`
  262.6 → 266.1 (264 → 267), `algebra` 195.3 → 198.8 (196 → 199), `all`
  543.6 → 547.1 (544 → 548).

## When the suites run

The full `npm run check` gate runs locally before every commit through the tracked
`.githooks/pre-commit` hook. No GitHub workflow runs the regression suite. The
publish workflow runs only a packaging safety net (`test:release`, `build`, and
`test:pack`) before publishing a new version from `main`. See `AGENTS.md` for the
commit, versioning, and publishing process.

Coverage thresholds are 95% for statements, functions, and lines and 90% for
branches. Thresholds are a floor; mathematical negative controls remain required
even when a line is already covered.
