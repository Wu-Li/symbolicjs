# Chapter 11 — Single-occurrence isolation as rewrite strategies

## Status

Complete on `roadmap`, executed before Chapter 10 as the revised plan orders.

## Impact map

- `src/solve/isolation/rules.ts`: every inverse operation the former queue engine
  supported is one named rule over a transient `__symbolicjs_isolate(expression,
  other)` state: unary signs, addition, both subtraction orientations,
  multiplication, both division orientations, square-root, reciprocal-root, odd and
  even integer powers, exponentials, `sqrt`, `exp`, natural/based/decimal
  logarithms, and absolute value. Patterns use `depends-on`/`free-of` target guards
  instead of occurrence counting, and each rule attaches the conditions of its
  inverse step as requirements.
- `src/core/rewrite.ts` and `src/core/rewrite-engine.ts` (additive):
  - `RewriteRule.condition` lets a rule decline after matching;
  - `RewriteRule.requirements` lets a conditional transformation return its
    obligations, which ordinary strategies now also record;
  - `RewriteEngine.search()` is a bounded first-in-first-out enumeration that keeps
    every branch. The existing combinators keep only one best candidate. It has
    visited-state detection over node plus requirements, step, state, and frontier
    limits, and a `charge` hook for caller budgets.
- `src/isolate.ts` is now an adapter. It checks the strategy applies (exactly one
  target occurrence), runs the search, charges the legacy solver budgets at the same
  points as before (one recursion-depth unit per state, one rewrite-step or
  total-work unit per expansion, branch units per branching rule, one candidate unit
  per terminal), verifies terminals through the shared verifier, and classifies the
  result. Degenerate-case exclusions are now identified by rule id from the search
  trace.
- Public types: `RewriteSearchEvent`, `RewriteSearchOptions`,
  `RewriteSearchResult`, and `RewriteSearchState` are exported (additive).
  `IsolationEngine` and `createIsolateEquation` keep their signatures.

## Verification

`test/isolation-parity.spec.ts` dual-runs a frozen copy of the queue-based engine
against the rule-based engine over 133 equations (`test/fixtures/isolation-parity.json`:
the permanent fixtures plus every literal isolation call in the suite). Kind,
semantic summary, reason, limit, printed solution values, and printed conditions are
identical for every case.

`test/isolation-rules.spec.ts` covers every rule, both operand orientations,
declined forms, branch ordering, budget event order, stopping from the budget hook,
converging branches, the frontier limit, and rule conditions and requirements in
ordinary strategies.

Benchmarks are unchanged (elementary corpus 640 ms against 626 ms before the
migration).

## Behavior notes

- Converging branches (for example the eight paths of `abs(abs(abs(x))) = 1`) are
  explored once instead of once per path, so budgets are consumed no faster than
  before and results are unchanged.
- The engine's own step, state, and frontier bounds sit above the solver budgets.
  If one is reached it is reported as the solver's `rewrite-steps` limit.

## Exit gate

Single-occurrence solving is implemented as a reusable rule pack executed by the
shared bounded search, plus shared candidate verification. The full `npm run check`
gate passes through the pre-commit hook.
