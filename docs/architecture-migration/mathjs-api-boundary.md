# Supported MathJS integration boundary

Chapter 1 introduces one narrow adapter around the configured MathJS instance. New
symbolic code should depend on that adapter or on a higher-level SymbolicJS service,
not reach into arbitrary MathJS internals.

## Factory dependencies

The experimental `math.symbolic` service requests exactly these instance-local
MathJS factory dependencies:

```text
ConstantNode
EqualityNode
FunctionNode
OperatorNode
ParenthesisNode
SymbolNode
mathWithTransform
parse
replacer
reviver
```

`EqualityNode` is the SymbolicJS custom node installed on the same MathJS instance.
`mathWithTransform` is retained by reference so constants and functions imported on
that instance remain visible without copying a global namespace.

The dependency list is exported internally as
`SYMBOLIC_MATHJS_DEPENDENCIES` and asserted by focused tests. Adding another direct
MathJS dependency requires updating this document and the boundary test.

## Supported node operations

SymbolicJS may use these public `MathNode` capabilities:

- `traverse`, `forEach`, `map`, and `transform`;
- `clone` and `equals`;
- `compile` and evaluation of the compiled expression;
- `toString`, `toTex`, `toHTML`, and JSON serialization;
- type-specific public fields exposed by MathJS node interfaces.

Nodes are created only with constructors supplied by the consumer's configured
MathJS instance. SymbolicJS does not attach metadata to caller-owned nodes and does
not mutate input trees.

## Instance extension APIs

The package continues to use MathJS `factory()` definitions and `math.import()` for
installation. `parse`, `replacer`, and `reviver` remain owned by the configured
instance, so custom numeric configuration, imported functions, custom constants,
and node revival stay instance-local. Numeric evaluation rebuilds nodes through
`replacer`/`reviver` rather than re-parsing their printed source, because MathJS
source text does not round-trip every typed constant (for example, a negative
constant base prints as `-3 ^ 2`).

Factories are published as MathJS-style dependency collections, one per function
plus install groups and `all` (see the API guide). Two MathJS import behaviours
shape `importDependencies`: a factory is resolved once, when first used, so a
dispatcher does not see an optional dependency imported later; and importing a
factory name twice throws. `importDependencies` skips present factories and
re-imports its dispatchers with `override` when solvers are added.

## Isolated private-hook exception

`src/equality-node.ts` implements a genuine custom MathJS node. Its compile and map
implementation necessarily calls the protected runtime hooks `_compile` and
`_ifNode`, which MathJS does not expose in the public TypeScript node interfaces.
Those assertions must remain confined to that file. The generalized symbolic core
must not add further private MathJS hook dependencies without an explicit design
review and compatibility test.

## MathJS compatibility contract

### Supported versions

The peer range is `mathjs >=15.2.0 <16`. The repository pins `mathjs@15.2.0` as a
development dependency, so the local pre-commit gate tests the minimum supported
version. GitHub runs only a packaging safety net, so the latest 15.x release is not
exercised automatically; run the gate against it before widening support or
releasing a minor version.

### Public MathJS APIs relied upon

| Area | APIs |
|---|---|
| Installation | `factory()` with optional (`?name`) dependencies, `math.import()` of dependency collections (with `override` to re-create dispatchers), `create()` with factory collections |
| Nodes | `ConstantNode`, `FunctionNode`, `OperatorNode`, `ParenthesisNode`, `SymbolNode` constructors; node traversal, transformation, `equals`, `compile`, `toString`, `toTex`, `toHTML`, `toJSON` |
| Parsing and serialization | `parse`, `replacer`, `reviver` |
| Namespace | `mathWithTransform`, read by reference for instance-local function and constant lookup |
| Simplification | `simplifyCore` (solver presentation, via `SymbolicKernel.simplify`) and `simplify` (polynomial presentation) |
| Values | `complex`, `bignumber`, `fraction`, and their `isComplex`/`isBigNumber`/`isFraction` markers |

Two MathJS behaviours are deliberately worked around:

- **Tolerance-based equality.** `equal`, and therefore `simplifyCore`, treat
  values within the configured `relTol`/`absTol` as equal: `simplifyCore(1e-17 * 1)`
  is `0`. Symbolic decisions use exact rational arithmetic (`exact-rational.ts`,
  `exact-value.ts`) instead. `SymbolicKernel.simplify` returns trees that contain
  tiny constants unchanged.
- **Lossy source text.** Printed source does not round-trip every typed constant
  (a negative base prints as `-3 ^ 2`; Complex and Fraction operands print without
  grouping). Evaluation uses the replacer/reviver, and solver output passes through
  `printSafe`.

### Custom functions and nodes

Function semantics are instance-local: each `SymbolicContext` owns a
`SymbolicRegistry`. A function the registry does not describe is opaque. It is
never assumed to have an inverse, a period, parity, or a range, so solvers decline
it rather than guess. Circular-function facts (`CircularSemantics`) are registry
entries, so an instance that replaces `sin` with different behaviour must also
provide matching semantics or none. Custom nodes other than `EqualityNode` are
treated as opaque structure by matching, canonicalization, and algebra views.

## Installed function help

The installer attaches each help record to its owning MathJS factory. Importing
one dependency collection keeps its help available without pulling in help for
unrelated operations. When an instance provides `Help` and `help`, the installer
uses `math.import` to extend name and reference lookup. Each lookup returns a
native `Help` object with its own arrays. The original lookup handles every
request outside the installed catalog. The registry is instance-local and uses
the factory's name and the current installed value to validate the match.

Architect review on 2026-11-30 accepted plan revision `731c9b77f79dee70` with
required changes. The implementation preserves factory identity and metadata
flags, uses the public MathJS import and Help APIs, checks the full installed
help inventory, and measures selective bundles and the packed consumer. The
[function reference](../function-reference.md) covers JavaScript-only exports
and service methods alongside the runtime help pages.
