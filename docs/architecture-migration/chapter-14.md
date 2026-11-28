# Chapter 14 — Public API consolidation, packaging, and documentation

## Status

In progress on `roadmap`. The items that do not change the package's public
commitments are done. The rest wait on maintainer decisions, listed below.

## Done

- **Internal factory groups.** `src/install.ts` splits the all-in-one list into
  `symbolicCoreFactories` (equations and `math.symbolic`) and
  `symbolicSolverFactories` (kernel facade, solvers, parametric tools).
  `symbolicjsFactories` is their concatenation in the same order. The groups are
  internal (not exported from the package root). `test/factory-groups.spec.ts`
  shows the core group installs alone with a working `math.symbolic`, and that the
  solver group can be added to the same instance later without duplicating the
  symbolic context.
- **Core-only size evidence.** `scripts/measure-module-graph.mjs` follows static
  imports through `dist/`. A core-only entry would reach 30 of 56 built modules,
  263 KB of 476 KB (55%). The rewrite contracts, rule packs, presentation, and all
  solvers are solver-only at runtime.
- **MathJS compatibility contract.** `mathjs-api-boundary.md` now records the
  supported versions, the public MathJS APIs relied upon, the two MathJS
  behaviours worked around (tolerance-based equality and lossy source text), and
  the registration expectations for custom functions and nodes.
- **Documentation.** The API guide covers the experimental service's equivalence
  stages, certificates, traces, verification requirements, rewrite conditions and
  requirements, bounded search, and the function registry. The testing guide
  describes the migration parity suites.
- **Legacy implementations.** No production code calls a legacy implementation.
  The frozen copies in `test/support/legacy-*.ts` exist only as parity oracles.

## Waiting on maintainer decisions

1. **The supported `math.symbolic` API.** The plan freezes a first supported
   surface (contexts and assumptions, predicates and judgments,
   canonicalization, structural analysis, matching, transformations,
   equivalence). That is a compatibility commitment; today everything under
   `math.symbolic` is documented as experimental.
2. **Subpath exports.** Whether to publish deliberate entry points (for example
   core-only, solvers, all-in-one) in `package.json` `exports`, and their names.
   The internal groups and size evidence above are ready for it.
3. **Bundle-size fixture.** The plan asks for a real bundler measurement with
   tree-shaking. That needs a bundler as a new development dependency.
4. **Legacy parity oracles.** Whether to keep `test/support/legacy-*.ts` and the
   parity suites as permanent regression oracles or retire them now that the
   migration is complete.
5. **Optional design documents** (the upstream MathJS review and the backend
   interface). These do not block the exit gate.
