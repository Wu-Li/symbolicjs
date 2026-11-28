# Chapter 14 — Public API consolidation, packaging, and documentation

## Status

Complete. The maintainer decisions are recorded below.

## Decisions

1. **`math.symbolic` stays experimental.** No part of the service is frozen as a
   supported API yet. The documentation keeps calling it experimental.
2. **Subpath exports: yes, as MathJS-style install groups.** See *Install groups*.
3. **Bundler: esbuild as a development dependency**, for the bundle-size and
   tree-shaking check.
4. **Legacy parity oracles: retired.** The frozen copies in
   `test/support/legacy-*.ts` and the dual-run parity specs are deleted. Their
   verified output is kept as recorded regression snapshots (see *Testing*).
5. **Optional design documents** (upstream MathJS review, backend interface):
   deferred.

Choosing the first new equation family, now that Chapter 13 has ended the freeze,
is also deferred.

## Install groups

The package follows MathJS's dependency-collection convention: plain objects of
`create*` factories, one per function (`polynomialSolveDependencies`, like MathJS's
`addDependencies`), each holding that function's factory and every symbolicjs
factory it needs, plus an `all` collection.

| Subpath | Group | Contents |
|---|---|---|
| `symbolicjs/core` | `coreDependencies` | `EqualityNode`, `parseEquation`, `equationSymbols`, `math.symbolic` |
| `symbolicjs/solve` | `solverBaseDependencies` | core, `symbolicKernel`, `solveEquation`, `solveEquationForAll`, parametric-family tools |
| `symbolicjs/solvers/isolation` | `isolateEquationDependencies` | single-occurrence isolation |
| `symbolicjs/solvers/polynomial` | `polynomialSolveDependencies` | polynomial solving |
| `symbolicjs/solvers/trigonometric` | `trigonometricSolveDependencies` | isolated trigonometric solving |
| `symbolicjs/solvers/compound-trigonometric` | `compoundTrigonometricSolveDependencies` | compound trigonometric solving (includes polynomial and trigonometric) |
| `symbolicjs/solvers/numeric` | `numericSolveDependencies` | bounded numeric fallback |
| `symbolicjs` | `all` | everything; re-exports every subpath |

- `solveEquation` declares every solver as an optional MathJS dependency
  (`?polynomialSolve`, …). `defaultSolverStrategies` registers a strategy only for
  an installed solver. With every solver installed, dispatch is unchanged: the
  dispatch snapshot (564 equation and option combinations, including traces)
  matches. The numeric strategy's guard no longer names the polynomial strategy;
  it is reached only after every exact strategy declines, which is equivalent.
- `importDependencies(math, ...collections)` installs groups incrementally. It
  skips factories already present, because MathJS refuses a second import, and
  re-imports the dispatchers it installed with `override` when a later call adds
  a solver, because MathJS resolves a factory once. `importsymbolicjs(math)` is
  `importDependencies(math, all)` and is now safe to call twice.
- `"sideEffects": false` is declared; no module does work at load time. Collections
  are built with a `/* @__PURE__ */` merge so unused ones tree-shake.
- `public-api.json` records each subpath's value exports
  (`subpathExports`); `migration-baseline.spec.ts` checks them and that the main
  entry re-exports the same bindings.

## Bundle sizes

`npm run test:bundle` (in the gate) bundles realistic consumer code for each group
with esbuild 0.28.2: MathJS external, minified, measured at the time of writing.

| Group | Modules | Minified | Gzip |
|---|---|---|---|
| core | 33 | 105 KB | 27.6 KB |
| solver base | 42 | 126 KB | 33.7 KB |
| base + isolation | 48 | 139 KB | 36.9 KB |
| base + polynomial | 51 | 157 KB | 41.5 KB |
| base + trigonometric | 45 | 136 KB | 36.3 KB |
| base + compound trigonometric | 58 | 177 KB | 46.2 KB |
| base + numeric | 44 | 133 KB | 35.6 KB |
| all | 65 | 192 KB | 49.7 KB |
| main entry, one helper (`pattern`) | 2 | 0.8 KB | 0.3 KB |

The check fails when a group pulls in another group's modules or grows past its
budget (about 12% above these sizes).

## Testing

`solver-regression.spec.ts` replaces the six dual-run parity specs. It records,
for the same corpora, what the parity specs compared: result semantics, printed
isolation values and conditions, polynomial numeric values (plus the print
round-trip invariant), trigonometric family values and condition kinds, and
dispatch traces. Each corpus matched the frozen implementation, apart from the
documented divergences, before the copies were deleted. A changed result fails
the suite. Intended changes are re-recorded with `-u` and reviewed in the diff.
`test/support/dual-run.ts` stays as a general harness for future replacements.

## Other work in this chapter

- **MathJS compatibility contract.** `mathjs-api-boundary.md` records the
  supported versions, the public MathJS APIs relied upon, the two MathJS
  behaviours worked around (tolerance-based equality and lossy source text), and
  the registration expectations for custom functions and nodes.
- **Documentation.** The API guide covers install groups and the experimental
  service: equivalence stages, certificates, traces, verification requirements,
  rewrite conditions and requirements, bounded search, and the function registry.
