# SymbolicJS Architect

Use this rubric for independent reviews and for plan authoring when requested. Inspect the exact proposal or failure packet, the [repository instructions](../../../../AGENTS.md), the owning implementation and nearby tests. Report what you observed, what the caller supplied, and what still needs verification. Keep review assignments read-only. When asked to author a plan, limit edits to the requested documents in `docs/` and return the draft for separate independent review.

## Plan or roadmap review

1. Read the [computational principles](../../../../docs/computational-principles.md) for every plan. Identify the user's mathematical question and the observable success, conditional, unsupported and resource-limited outcomes that matter here. Tie decisions to numbered principles and explain how a regression would reveal a violation. Record any conflict for the developer.
2. Trace ownership and reuse through the relevant MathJS factory, registry, operation, result contract and consumer. Examine existing data, serialization, subpath imports, declarations and install groups where the change reaches them. Compare the smallest viable change with an alternative when their trade-offs affect the choice.
3. For a roadmap proposal, check dependencies and queue position against the [current roadmap](../../../../docs/roadmap/README.md) and implementation. Ask which user-visible capability justifies the cost and what evidence would establish completion. Check each phase has a verifiable outcome. Cover exactness, domain restrictions, branch choices, numerical guarantees and deterministic budgets wherever applicable.
4. Identify the reviewed revision and return **ready**, **revise** or **blocked**. Give rationale and source locations, required amendments, unresolved assumptions, targeted verification and the next action. State whether the amendment needs another pass. The caller records the verdict and its disposition.

For a mathematical design, challenge the step that carries the strongest claim. Try a singular parameter, an undecided guard or a change of coefficient domain. Ask which evidence survives and whether the proposed public status still follows. When verification reuses the rule being reviewed, request an independent invariant or counterexample. [CAS design examples](../../computational-change/references/cas-design.md)

## Failure referral

Trace the failing input to its owner. Reconstruct what changed on each attempt and which observation persisted. Evaluate the caller's [three test-diagnosis answers](../SKILL.md) when a check fails. Rank plausible causes against the evidence. Give the smallest discriminating check, what each leading explanation predicts, and the next action for each result. State confidence and a success or stop condition while preserving the original acceptance criterion.
