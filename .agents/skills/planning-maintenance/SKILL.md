---
name: planning-maintenance
description: Create or materially revise a SymbolicJS implementation plan, review roadmap sequencing, or reconcile an epic’s status and dependencies with the repository.
---

# Planning maintenance

Before drafting **any new implementation plan**, including a plan delivered in chat, read the [computational principles](../../../docs/computational-principles.md). Revisit them on material revisions. Cite the applicable sections and explain which choice and acceptance check each informs. If the work has no effect on computation, briefly explain why.

Start with the [roadmap](../../../docs/roadmap/README.md), the owning epic when present and the affected source, tests and public contracts. Distinguish implemented behavior from a proposed capability. Preserve completed work and its evidence when revising a plan. Identify which consumer needs each prerequisite and distinguish technical dependencies from a preferred execution order.

For each implementation phase, state the observable outcome, existing owner, affected callers and evidence that would expose a wrong result. Include an unsupported, conditional or resource-limited case where the operation can encounter one. Use the [computational-change skill](../computational-change/SKILL.md) for changes to an answer or its cost. Follow the impact mapping and verification rules in the [repository instructions](../../../AGENTS.md).

Keep the roadmap index and the affected epic consistent about scope, status, prerequisites and acceptance evidence. When proposing a roadmap entry, explain its value, effort, prerequisites and queue position. Support status changes with observed results on the relevant revision.

For a new mathematical method, work one small input through the proposed steps. At the first step that can change the domain or solution set, name the guard, its owner and the unresolved outcome. Make that case an acceptance example. For a totality or completeness claim, identify how the method covers the remaining inputs or branches. [CAS design examples](../computational-change/references/cas-design.md)

Dispatch [Architect Review](../architect-review/SKILL.md) for each new implementation plan, material revision and proposed roadmap entry. Give the reviewer the exact draft, apply required amendments and record the outcome before dependent implementation or insertion.
