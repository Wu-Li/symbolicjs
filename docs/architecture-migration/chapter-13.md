# Chapter 13 — Solver-strategy registry

## Status

Complete on `roadmap`.

## Impact map

- `src/solve/strategies.ts` defines the `SolverStrategy` contract:
  - id, priority, supported domains, and an approximate flag;
  - a completeness claim;
  - an applicability judgment;
  - a decline test ("not mine: try the next strategy");
  - a partial policy: `terminal`, `collect`, or `merge`;
  - whether a contradiction defers to earlier partial results;
  - an optional diagnostic rule id and an optional finalization.
- The default registry expresses the former hard-coded precedence exactly:
  `complex-polynomial` (complex domain only), `single-occurrence-isolation`,
  `trigonometric`, `compound-trigonometric`, `rational-polynomial`, and
  `bounded-numeric-search`. Exact strategies always precede approximate ones,
  whatever their priorities, and numeric search runs only when requested and only
  after an unsupported polynomial result with no partials.
- `dispatch()` is a generic loop over the registered strategies. The special cases
  the former dispatcher hard-coded are now strategy properties:
  - the polynomial solver's numeric-variant trace ids (`traceRule`);
  - promotion of `no-rule` to `unsupported-trig-form` (`finalize`);
  - the complex-domain mapping to `unsupported-domain` (`finalize`).
- Partial merging deduplicates by canonical structural identity
  (`SymbolicKernel.canonicalKey`) instead of printed strings.
  `mergePartialSolveResults` gains an optional identity parameter; its default
  stays the printed form.
- `solveEquation` and `solveEquationForAll` keep their signatures. Registration
  is internal for now; public plugin registration remains deferred until the
  security and soundness contract is reviewed.

## Verification

- `test/dispatch-parity.spec.ts` dual-runs a frozen copy of the hard-coded
  dispatcher against the registry over 141 equations, each under four option sets
  (default, diagnostics, complex domain, numeric fallback with an interval). Result
  semantics and the full dispatch trace are identical in all 564 runs.
- `test/solver-strategies.spec.ts` covers exact-before-approximate ordering,
  domain eligibility, every partial policy, contradiction deferral, finalization,
  canonical merging, and adding a new strategy without changing `dispatch()`.

## Exit gate

Equation solving is one registered application over the shared symbolic layer:
adding a solver means registering a strategy, not editing a dispatcher. Under the
revised plan (principle 13), passing this gate ends the freeze on new equation
families. No new family is added in this chapter; choosing the first one from a
real equation corpus is a product decision.
