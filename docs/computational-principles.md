# Computational principles

Preserve the meaning of the caller's mathematical question. Every answer needs a justification from the inputs, domain and requested operation. When the library can answer only part of the question, the result must say which part and why.

This is the design and review standard for symbolicjs. The eight principles retain their numbering from Spoke's charter. The examples and acceptance checks below apply them to MathJS expressions, solver strategies and public results. [Upstream charter, pinned to the imported revision](https://github.com/Wu-Li/spoke/blob/9b812709cc06e7c9c6f88cc23c732a5bd541706c/docs/dev/articles/design-principles/spoke-computational-principles.md)

## 1. Soundness before completeness

Justify every reported candidate against the original problem, including its domain and assumptions. Claim a complete set only when the method also accounts for every branch, excluded case and multiplicity the contract requires. Substitution can verify an individual root while leaving enumeration incomplete. Keep the hole at zero when simplifying `x/x` to 1. In generic mode disclose the exceptions on which an answer depends.

## 2. Determinism with explicit inputs

Identify the expression, target, bindings, assumptions, domain, MathJS configuration, installed capabilities, registry semantics, numeric policy and limits that determine the answer. Capture any seed or external sample and specify how draws are assigned across permissible traversal orders. Replay with the same complete inputs must reproduce the mathematical result and its status. Record semantic versions or changes needed to interpret persisted inputs and results. Express reproducible cutoffs in work units. Report a deadline or cancellation as an interruption.

## 3. Independence from representation and evaluation order

State which transformations preserve the question. Permuting a set of assumptions or equations must preserve the answer. Consistently renaming free variables and generated parameters must rename the solution correspondingly, respecting scope and capture. Sorting names can give a reproducible pivot choice and still lose solutions after a rename. Compare the denoted set, with its conditions and completeness. Exercise parsed, constructed and revived nodes where the operation accepts them. Inlining a pure subexpression must preserve the answer when bindings and numeric operations are preserved. Reassociation in binary64 arithmetic can change the question.

## 4. One meaning across compositions and interfaces

A direct strategy, dispatcher and installed subpath offering the same operation with the same capabilities must agree on the solutions, requirements and guarantees. Formatting may differ. Track definedness and unresolved cases through rewrites, substitutions, set operations and presentation. An unknown predicate leaves its branch open. For Boolean combinations, specify which operands suffice to decide the result and preserve that decision under any declared commutative reordering. A failure in an irrelevant operand need not invalidate a result already established independently.

## 5. Explicit mathematical domains, ambiguity and numerical guarantees

Declare the mathematical domain, branches, endpoint inclusion, multiplicity, ordering or tie policy, and all numeric coercions relevant to the operation. Preserve all admissible choices unless the caller requests a selection rule. Distinguish exact equality, structural identity and tolerance-based comparison. A tolerance can merge distinct roots, and increasing floating-point precision alone cannot certify an endpoint. Label exact results, certified enclosures, approximate candidates and heuristic error estimates with the guarantees each provides. A small residual alone establishes neither uniqueness nor a bound on the solution error.

## 6. Coherent revisions and controlled effects

Use one consistent input and registry/configuration revision throughout each operation. Keep caller nodes and scope intact. Stage changes to registries or installed capabilities so failure or retry cannot leave a partially usable operation. Cached facts, diagnostics and published values must describe the same inputs. Evaluation of an expression for inspection must respect branch semantics and the operation's contract for effects. For example, an effectful scope function cannot safely be called as a speculative proof step. Stateful iteration needs an explicit initial state and transition rule.

## 7. Honest failures and inspectable explanations

A contradiction requires evidence that the requested solution set is empty. Distinguish it from domain failure, ambiguity, partial coverage, an unsupported input, inconclusive verification, exhausted work and interruption. Use the operation's typed outcomes and documented reasons. Include the relevant expression, target, assumptions, method, missing decision or exhausted budget so the caller can explain or reproduce the outcome. Diagnostic traces may vary in incidental order while identifying the same mathematical cause.

## 8. Optimization preserves meaning and limits preserve honesty

Cache keys and lifetimes must cover every semantic input used by a computation. Compare fresh and reused work against an independently known answer, including after changing a relevant binding, assumption or registry entry. Specify work accounting when cache reuse, sharing a subtree, or strategy order could change budgeted acceptance. Exhaustion may yield a labelled partial result, a limit, or an undecided predicate under its contract. Retaining only the first visited candidates cannot establish completeness. Measure performance on a stated workload and environment, keeping correctness and timing as separate acceptance criteria.

## Evidence for a plan

Cite the numbered principles that constrain each design decision. For a computational change, name the public observation, the rule or certificate that justifies it, and a case that would expose an unjustified answer. Pair an independent known-answer case with a relevant transformation, such as permuting equations, changing the cache state or round-tripping a node. Exercise a boundary where the proof fails or a budget runs out. Sampling can falsify a claim. Exact, complete or divergent outcomes require evidence sufficient for that claim.

Use the existing conformance, property and operation-specific tests. If a feature cannot meet a guarantee, specify its unsupported class, diagnostic and acceptance case in the plan. A change to a principle requires an explicit developer decision, rationale and compatibility assessment. [Conformance corpus](conformance.md) · [Testing conventions](testing.md)
