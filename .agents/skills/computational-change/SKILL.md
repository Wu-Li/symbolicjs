---
name: computational-change
description: Design, implement or review SymbolicJS rewrites, predicates, algebra, solvers and numerical methods when a change can affect a mathematical answer, its conditions, completeness or cost.
---

# Computational change

Read the [computational principles](../../../docs/computational-principles.md). Identify the published operation, its mathematical domain, and the specific guarantee at risk. Trace one input from a supported entry point through its owning evaluator to a consumer of the result. Include relevant context such as the target symbol, assumptions, numeric configuration and work budget. The [API reference](../../../docs/api.md) describes the existing interfaces.

Write the proposed rule or algorithm step with its hypotheses. Identify how the implementation can establish each hypothesis and what its public result means if one is false or unknown. Exercise a small case with an independently known answer and a case across the boundary. For rewrites, equation transformations, coefficient arithmetic and numerical predicates, choose the relevant [CAS design example](references/cas-design.md).

For changes to representation, composition or execution order, pick a transformation that preserves meaning under the declared domain. Compare the transformed answer, conditions and outcome through the affected interfaces. Respect caller-declared ordering and floating-point operation order. For cache changes, compare fresh and reused evaluation of the same final inputs, including a run after changing a relevant assumption or option. Keep the independent expected answer alongside the comparison.

Exercise exhaustion when a work limit can stop the operation. Check that a caller can distinguish a limit or partial answer from a complete result. For performance claims, compare the same workload, runtime, configuration and cache conditions before and after the change. Select checks from the [repository instructions](../../../AGENTS.md) and report correctness evidence separately from timings.
