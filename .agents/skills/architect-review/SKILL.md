---
name: architect-review
description: Dispatch the symbolicjs Architect for a new or materially amended implementation plan, proposed roadmap entry, three failed remedies for one problem, or an earlier diagnostic impasse.
---

# Architect review

The caller owns the referral, review record and follow-through. Dispatch as soon as one of these triggers applies.

| Trigger | Timing and evidence |
| --- | --- |
| New implementation plan or material amendment | Before implementing the exact draft, including a plan written in chat or in a host planning tool. Changes to scope, acceptance, semantics, authority, dependencies, data format or verification strategy require fresh review. Execution notes and wording corrections can use the existing review. |
| Proposed roadmap entry | Before insertion, submit scope, value, effort, prerequisites and proposed position. One independent review can cover both plan and entry when it sees both. |
| Repeated failure or impasse | After three failed remedies for the same unresolved problem, refer before trying a fourth. Refer sooner when there is no defensible next diagnostic. |

An attempt is a distinct corrective change followed by evidence that the same problem persists. Carry the hypothesis, change, observation and count through handoffs and across product, build, tool, test, harness and oracle changes. Initial observations, expected failures and reruns of an unchanged diagnostic are observations only.

For a failing check, include these answers in the referral. Work them out once a check has failed twice with a fix between.

1. What evidence locates the fault in the product, harness or expected result?
2. What change in product behavior should fail this check? Have you observed that failure?
3. Should the check be kept, fixed, narrowed, replaced or dropped? If dropping it, identify the other check that proves the same criterion.

## Dispatch

Send the goal, existing authorization, exact draft or proposal revision, affected owners, relevant computational principles, acceptance checks and unresolved decisions. For a blocker, send the expected and observed behavior, reproducer or error, remedies tried and next hypothesis.

Start a fresh instance of the named project `architect` using the host's custom-agent facility. The [Codex agent](../../../.codex/agents/architect.toml) and [Claude Code agent](../../../.claude/agents/architect.md) use the same [review rubric](references/architect.md). A plan the Architect authored also needs a fresh independent reviewer.

If the host cannot dispatch the project agent (for example, a Codex session with project-local configuration disabled), run Claude Code's project agent from the repository root, using its installed executable path if needed. For a review from a saved handoff, run

```sh
claude -p --agent architect --model opus --effort high --permission-mode plan \
  --tools 'Read,Grep,Glob' < handoff.txt
```

Check that the named reviewer returned a substantive verdict on the supplied revision. If dispatch fails, record the error and retry condition. Continue independent work while the dependent implementation, insertion or next remedy waits.

## Record the decision

In the plan, existing task handoff or blocker record, give the date, identifiable revision, reviewer and host, verdict or diagnosis, disposition of amendments and next action. Reference that record at roadmap insertion. Address required changes before implementation. Send a material redesign or an explicit re-review request through another independent pass. For blockers, perform the recommended diagnostic and record what happened. Review advises within the user's existing authorization.
