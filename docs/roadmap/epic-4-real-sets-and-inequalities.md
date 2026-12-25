# Epic 4: real solution sets, inequalities and extrema

**Survey rows:**
- "Solving elementary inequalities and describing solution sets" (1 → 4)
- "Extrema, monotonicity and convexity of real functions" (2 → 4)

**Review:** architect review 1 adopted. The binding *Review decisions* below override the chapter text where they differ.
**Release:** 0.11.0 prepared on `roadmap`. E4.1a–E4.6 are complete. **Depends on:**
- E1: sign facts and monotonicity facets;
- E2: factorization and real-root isolation;
- E3: derivatives.

## Goal

1. Exact real solution sets as a first-class value.
2. Domains of expressions.
3. Polynomial, rational and monotone-function inequalities in one variable.
4. Critical points, monotonicity and convexity intervals of real functions.

## Non-goals

- Inequalities in several variables (semialgebraic sets).
- Parameters in endpoints whose order is unknown under the supplied assumptions return `unsupported`.
- Trigonometric inequalities.
- Global optimisation.

## Public API (fixed in this plan)

`RealSet` belongs to `core`. `solveInequality` and `domainOf` belong to `inequalities`. Critical points, monotonicity and convexity belong to `analysis`, which consumes E3 differentiation.

| Name | Returns |
|---|---|
| `RealSet` (immutable class) | a union of disjoint intervals and isolated points; finite endpoints have exact representations, and infinite endpoints are open. Methods: `union`, `intersect`, `difference`, `complement`, `equals`, `isSubsetOf`, `contains(value)`, `isEmpty`, `toString()` (`(-Infinity, 2) ∪ [3, 5]`), `toTex`, `toJSON` and `RealSet.fromJSON` (E4.1a) A certified isolating representation identifies an exact algebraic endpoint |
| `solveInequality(inequality, target, options?)` | `InequalityResult`; comparisons, chains and supported Boolean compositions as specified below |
| `domainOf(expression, variable, options?)` | `SetResult` |
| `criticalPoints(expression, variable, options?)` | `CriticalPointsResult` |
| `monotonicity(expression, variable, options?)` | `IntervalsResult` with `increasing` and `decreasing` |
| `convexity(expression, variable, options?)` | `IntervalsResult` with `convex` and `concave` |

`InequalityResult` distinguishes a complete `set`, a `partial` result (certified `inside` and conservative `undecided` regions), `unsupported` and `limit`. The binding result shape is given below.

- It is a separate union from `SolveResult`.
- The options are those of solving: `conditions`, `assumptions`, `limits`,
  `diagnostics`.
- `interval` intersects the result.

The names are free in MathJS 15.2. A collision test covers them.

## Chapters

### E4.1 `RealSet`

- First implement rational and infinite endpoint comparison and set normalization in `src/sets/real-set.ts`. Then implement the algebraic comparator and a separate certified comparator for supported transcendental constants using directed rounding and bounded precision escalation (E4.1b and E4.1c, in `symbolicjs/inequalities`, decision 6). Normalize using proven ordering and equality; bounded comparison outcomes propagate through internal set operations.
- Round-trip exact endpoint identities, including their defining polynomial and isolating bracket, through `RealSet.fromJSON(json, math)`.
- Tests: algebraic laws (De Morgan, idempotence, absorption) by property tests over
  rational endpoints; printing.

#### E4.1a `RealSet` over rational and infinite endpoints (revised after review 8; second pass pending)

Split (README follow-up 3): **E4.1a** the immutable `RealSet` with exact rational and infinite endpoints, the internal
comparator-parametrised set algebra, printing and JSON (this plan, `symbolicjs/core`); **E4.1b** the algebraic endpoint
kind and comparator (binding decision 1), which lives in `inequalities`, not in `src/sets/`; **E4.1c** the certified
comparator for transcendental constants (also `inequalities`). Epic-start fold: the binding *Review decisions* govern; the
E4.1 bullet and the "Public API" table are brought in line with this section.

**Claim (principles 1, 3, 4, 5).** A `RealSet` denotes exactly one subset of ℝ: the union of its pieces, each an interval
or a point with exact endpoints. Set operations are the set-theoretic ones on that denotation, with no tolerance and no
floating point. **Instance invariant:** every endpoint in a `RealSet` has a certified order against every other endpoint
of the same set (this is what the decision-1 `RangeError` enforces). For rational and infinite endpoints, equal
denotations have one normal form, so structural equality is set equality; for later endpoint kinds `equals` is defined
through the comparator, never through `toJSON`.

**Endpoints and the deferred seam (review 8 R1 and review 9; principles 4, 6).** `Endpoint = {kind: 'infinity', sign: -1 | 1} |
{kind: 'rational', value: ExactRational}`; the exported `RealSetEndpoint` type is documented as an **open union** (`kind` will
gain members in E4.1b and E4.1c; the CHANGELOG says so). In E4.1a every pair of endpoints has a decided order, the
internal algebra (`src/sets/operations.ts`, not exported from any entry) takes the comparator as a parameter defaulting to
the total rational/infinite comparison, and **all operations are total**. **Scope narrowing (review 9, recorded):** the
extension-endpoint contract (`compareTo`/`enclosure`/`toString`/`toTex`/`toJSON`), the enclosure-first dispatcher rules,
the budgeted comparator, the per-`math` reviver mechanism (`inequalities` contributing a factory such as
`math.realSetEndpoints`; the architect's R1-A), the `inside`/`undecided` partial construction (cluster closure, R1-C) and
the public `RangeError` on undecided comparisons are **E4.1b's** and are specified and reviewed there against real
algebraic endpoints. Reason: README release mechanics: nothing on `roadmap` is published until the maintainer merges, and
Epic 4 lands as one 0.11.0, so E4.1a makes no compatibility promise across the E4.1 chapters and E4.1b may extend its
internals; designing the seam before its first user is the speculative part. The E4.1a `toJSON` is a function of the denoted
set (rationals and infinities only; for the later kinds E4.1b states the canonical forms, and E4.1c's `toJSON` is a function
of the representation because equality of transcendental constants cannot be proven by enclosures).

**Normal form.** A piece is `{lo, loClosed, hi, hiClosed}`; a point is the closed degenerate piece `[a, a]`; infinite
endpoints are open. Pieces are non-empty, sorted, pairwise disjoint and **non-adjacent**. Bounds compare by value and then
by closedness: as a lower bound closed precedes open at the same value, as an upper bound open precedes closed; pieces that
overlap, or touch at a shared value where at least one side is closed, are merged (`[1,2) ∪ [2,3]` is `[1,3]`;
`(1,2) ∪ (2,3)` stays two pieces; `(1,2) ∪ {2} ∪ (2,3)` is `(1,3)`).

**Inputs (R2, R7; principles 4, 5).** One parser: `src/core/exact-rational.ts` gains exported `normalizeRational`,
`compareRationals` and `parseRational` (reusing its `fromValue`/`fromDecimal`; the duplicates in `real-roots.ts` are
replaced), and `ExactRational` becomes a public type export. An endpoint input is: a **JS number read as the shortest
decimal it prints as** (so `0.1` is 1/10, as in every other symbolicjs operation: `solveInequality('x > 0.1')` and
`RealSet.interval(0.1, Infinity, {loClosed: false})` denote the same set; a caller who wants the binary value passes an
`ExactRational`), a bigint, a BigNumber or Fraction through the same reader, an `ExactRational` (copied: later mutation of
the caller's object never changes the set), or a string with the grammar `[+-]?(digits)(.digits)?([eE][+-]?digits)?` or an
integer fraction `'p/q'` (whitespace trimmed; `'.5'` and `'5.'` accepted, `'Infinity'` and `'-Infinity'` for the infinite
ends). `-0` is 0. A value above the reader's 4096-bit bound (including an exponent beyond it, `'1e5000'`) is a `RangeError` with its own message, and a zero mantissa is zero whatever the exponent (`'0e5000'` is 0): `parseRational` keeps malformed, bound and zero apart. Wrong types
(booleans, objects that are none of the above, `NaN`) are a `TypeError`; a finite-only position given `±Infinity` is
a `RangeError`; a malformed string is a `RangeError` ("not an exact rational"). A closed infinite end, `lo > hi`, or `lo =
hi` unless both closed is a `RangeError`. `RealSet.from(pieces)` takes `{lo, hi, loClosed?, hiClosed?}` with closedness
defaulting to closed at finite ends, sorts and normalises, and **drops nothing silently**: an empty piece is a `RangeError`
(the generator for tests avoids them). The constructor is guarded by a module-private token, so `new RealSet(bogus)` is a
`TypeError` and normalisation cannot be bypassed.

**API (immutable, frozen; not a MathJS type, decision 8).** `RealSet.empty()`, `RealSet.all()`, `RealSet.point(x)`,
`RealSet.interval(lo, hi, {loClosed?, hiClosed?})`, `RealSet.from(pieces)`, `RealSet.fromJSON(json, math?)`; instance
`union`, `intersect`, `difference` (decision 8's "common domain minus the complete equality set"), `complement`, `equals`
(semantic equality through the comparator), `isSubsetOf` (checks the containment claims of a partial result), `isEmpty`,
`contains(x)` (same inputs; `NaN` is a `TypeError`, `±Infinity` a `RangeError`: no point of ℝ is infinite), `pieces`, `toString`, `toTex`, `toJSON`. `toString()` is
`(-Infinity, 2) ∪ [3, 5]`, a point `{2}`, `∅`, the whole line `(-Infinity, Infinity)`, rationals as `3`, `1/3`, `-1/3`;
`toTex()` uses `\cup`, `\infty`, `\{2\}`, `\varnothing`, `\frac{1}{3}`.

**JSON (R4; principle 2).** `{kind: 'real-set', version: 1, pieces: [{lo, loClosed, hi, hiClosed}]}`, endpoints
`{kind: 'infinity', sign}` or `{kind: 'rational', numerator, denominator}` as strings under the grammar `^-?(0|[1-9]\d*)$`
and `^[1-9]\d*$` (a zero denominator is a `RangeError`; `''`, `' 1'`, `'0x10'` are rejected); booleans are strict; **extra keys
are rejected** (`TypeError`); the document is validated and normalised through the constructor path (`TypeError` for shape,
`RangeError` for an invalid piece). Round trip `fromJSON(JSON.parse(JSON.stringify(s)))` equals `s`.

**Packaging (R5, R8; principle 8).** `src/sets/endpoint.ts`, `src/sets/operations.ts`, `src/sets/real-set.ts` (no static
initialisers and no top-level effects, so the main-entry one-helper case stays within 5 KB), `RealSet` and the types
`RealSetPiece`, `RealSetEndpoint`, `RealSetJSON`, `RealSetInput`, `ExactRational` exported from `symbolicjs/core` and the
main entry; `public-api.json`; `module-map.json`; `docs/api.md` "Real sets"; CHANGELOG. `scripts/verify-bundle.mjs` gains a
**`core RealSet`** case (imports `RealSet` from `entries/core.js` and runs `union`, `toString` and `fromJSON` so it is not
tree-shaken) excluding every `algebra/*` module, `BASE_MODULES`, the solvers and the calculus modules, with its own recorded
budget; the existing `core` row is unchanged.

**Acceptance (independent oracles).**
1. **Exhaustive membership oracle (principles 1, 5):** for random raw piece lists over small rational endpoints (duplicates,
   overlaps, touching, degenerate closed `[a,a]` pieces), the oracle for binary operations is built from the union of both
   operands' raw endpoints: membership is constant on every open cell between consecutive endpoints, so checking each
   endpoint, each midpoint of consecutive endpoints and one point beyond each end is a **complete decision** and is claimed
   as one. `contains` on the normalised set must agree with the direct definition on the raw list, and `union` is `or`,
   `intersect` is `and`, `difference` is `and not`, `complement` is `not`, `isSubsetOf` and `equals` agree with the oracle.
2. **Canonicity:** two random raw lists are oracle-equal exactly when their `toJSON()` outputs are equal and exactly when
   `equals` holds. An independent **normal-form validator** (sorted, non-empty, disjoint, non-adjacent, infinities open)
   runs on every output.
3. Algebraic laws on normal forms: commutativity, associativity, distributivity, idempotence, absorption, De Morgan, double
   complement, `A ∪ ¬A = ℝ`, `A ∩ ¬A = ∅`, `A \ B = A ∩ ¬B`, subset reflexive and antisymmetric.
4. Boundary cases: closedness ties (`[1,3) ∪ [1,3]`, `(1,3) ∪ {1}`, `(1,3] ∪ {3}`, `[1,2] ∪ (2,3]`, `(1,2) ∪ (2,3)` kept
   apart, `(1,2) ∪ {2} ∪ (2,3)` merged), complements of a point, ∅ and ℝ, infinity edges (`point(Infinity)`,
   `interval(Infinity, Infinity)`, a lower end of +∞, an upper end of −∞ are errors), `-0`.
5. **Float-exposing and form cases:** `2^53` against `2^53 + 1` as bigints; `1/3` against `33333333333333333/10^17`; `2/4`
   against `1/2`; `0.5`, `'1/2'`, `'0.5'` and `{numerator: 1n, denominator: 2n}` give equal sets; `0.1` is 1/10 (the cross-interface
   point with the solver's decimal reading); an `ExactRational` mutated after construction leaves the set unchanged; the
   4096-bit bound is a `RangeError` (`'1e5000'`) while `'0e5000'` is 0; every error case above, including `new RealSet(bogus)`.
6. **Parametrised comparator (E4.1a scope):** the internal operations run with a counting rational comparator and give the same results as the default one (the parametrisation is real, not decorative); the undecided branch, the partial construction and their acceptance are E4.1b's.
7. Printing (hand-written expected strings, including fractions, negatives, points, ∅, the whole line, in `toString` and
   `toTex`), JSON round trip and strict rejection of malformed documents (extra keys, bad grammar, unknown kind and
   version), immutability (frozen set, pieces and endpoints; operands never mutated). A 2,000-piece smoke run is not an
   acceptance criterion for performance (correctness and timing stay separate).
8. Targeted: `test/real-set.spec.ts`, `test/exact-rational.spec.ts` (if present) and the real-roots tests (the shared parser),
   `test/migration-baseline.spec.ts`, `test/public-api.types.ts` through `npm run typecheck`, `npm run build`,
   `npm run test:bundle`, `npm run test:pack`, then the full gate.

#### E4.1b Algebraic endpoints and undecided comparisons (revised after reviews 10 and 11)

Scope: the algebraic endpoint kind (binding decision 1, amended below), the extension-endpoint seam in `core`, the
undecided-comparison machinery and the first piece of `symbolicjs/inequalities`. E4.1c (transcendental constants) plugs into
the same seam. **R1 mapping (reviews 8 to 10):** R1-A reviver location is *Install group and revivers*; R1-B dispatcher
contract is *Seam in core*; R1-C partial construction is *Set algebra under undecided comparisons* (**deviation:** the
under/over construction replaces the cluster closure; its cost is stated there); R1-D type openness is *Seam in core*
(branding) and the open `RealSetEndpointJSON`; R1-E canonicity is *Algebraic endpoint*; R1-F decision-1 amendment is the
dated amendment appended to decision 1.

**Seam in `core` (principles 2, 3, 4, 6, 8).**
- *Extension endpoints.* An extension endpoint is an immutable object created through core's `defineExtensionEndpoint(spec)`,
  which registers it in a module-private `WeakSet` (the brand); `endpointFromInput` accepts only branded instances, so a
  JSON-shaped `{kind: 'algebraic', ...}` given to `RealSet.interval` is a `TypeError`. The spec supplies `kind`,
  `enclosure()` (stored, total and pure: an **open** rational interval `(lo, hi)` containing the value **strictly**, width
  fixed at construction), `enclose(width, work)` (a pure, deterministic open rational interval of width ≤ `width` containing
  the value strictly, or `null` when `work` is exhausted; never memoised in a way that changes later answers),
  `sameValue(other)` (`true`/`false` for same-kind canonical forms, `undefined` otherwise), `toString()`, `toTex()` and
  `toJSON()`. Core does **not** import `algebra`: the budget is a core `WorkCounter` interface `{charge(units: number):
  boolean}` (false when exhausted, never throws); the extension converts its own budget exhaustion (E2's
  `PolynomialWorkExceeded`) into `null`. The dispatcher never catches exceptions blanket-style, and checks that results are
  `-1 | 0 | 1 | 'undecided'`.
- *Dispatcher* `compareEndpoints(a, b, work?)` returns `-1 | 0 | 1 | 'undecided'`: rationals and infinities exactly; for a pair
  with an extension the arguments are first put in **canonical order** (kind rank, then the `toJSON` key), so the sequence of
  calls, the work charged and the answer are identical for `(a, b)` and `(b, a)` and the result is exactly antisymmetric by
  construction (answer for the reverse order is the negation). Steps: (1) `a.sameValue(b) === true` gives `0`; (2) compare the
  stored open enclosures, and if one's `hi ≤` the other's `lo` the order is decided (valid because each value is strictly
  inside its open interval, so a shared dyadic endpoint decides; a rational is the degenerate interval `[r, r]` and
  `r ≤ lo` or `hi ≤ r` decides); (3) otherwise refine with `enclose(width, work)` in rounds on the schedule `w₀ = ½·(widest extension enclosure width)`,
  `w_{k+1} = w_k²` (the width squares, so the cost stays linear in the digits), until decided, an `enclose` returns `null`, or
  the denominators exceed the 4096-bit bound, which gives `'undecided'`. **The dispatcher itself charges at least one unit
  per round** (termination does not rely on the extension charging honestly), a missing `work` means the **default** budget
  (never unlimited), and every `enclose` result is checked to be a rational open interval with `lo < hi` and width ≤ the
  requested one (else `'undecided'`). An infinity against an extension is decided first at no cost. **Canonical order:** core
  kinds before extension kinds, then the `kind` string, then the canonical `toJSON` string; equal kind and equal canonical
  string is `0`. `sameValue` is called only between two extension operands of the **same kind**. A rational inside the interval is refined away because the root is
  irrational (this terminates; the livelock of closed-bracket refinement for a dyadic `r` cannot occur), while two cross-kind
  values that are equal but not provably so never separate and end `'undecided'` at the budget. Different kinds need no
  per-kind `compareTo`: every comparison is by enclosures, equality only by `sameValue`.
- *Work.* One `WorkCounter` per operation call, in the extension's deterministic units; the public default is 10,000 units.

**Set algebra under undecided comparisons (principle 1; answer to R1-C).**
- *Total algebra and determinism.* Binary operations are deterministic **merges of the two normal forms** (never
  `Array.prototype.sort` over the concatenation), with symmetric tie handling, so the sequence of endpoint pairs compared is
  invariant under swapping the operands and `A ∪ B` and `B ∪ A` get the same status and the same set under a budget.
  Raw input to `from` is sorted by a repo-written merge sort (under a tight budget whether `from` throws can depend on the input
  order; the value on success cannot, recorded); `fromJSON` validates that the document is already in normal form by comparing
  consecutive endpoints (which `toJSON` guarantees) instead of sorting. Single-operand operations (`complement`, `isEmpty`,
  `toString`, `toTex`, `toJSON`) perform **no comparisons** (the instance invariant orders the endpoints). `equals` uses a
  separate `equalEndpoints` (structural for rationals, `sameValue` for extension kinds), so it is total for canonical kinds. `equalEndpoints` returns `false` only for the same canonical kind or for kinds whose value
  sets are disjoint (rational against algebraic: degree ≥ 2 means irrational); otherwise it falls back to the comparator and may be
  undecided (an obligation on E4.1c, whose constants may be algebraic).
- *Fallback on an undecided comparison.* The internal operation runs the exact merge with a comparator that raises an internal
  signal at the first `'undecided'`; with none it returns the exact set. On the signal it computes the pair algebra: every
  operand `A` is replaced by `(under(A), over(A))` with `under ⊆ A ⊆ over`, built by moving **each extension endpoint to the
  bound of its stored enclosure** (`enclosure()`, total and cheap; rationals and infinities unchanged): `under` moves a lower
  bound to the enclosure's upper end and an upper bound to its lower end and makes the bound **closed**; `over` moves
  outward and makes the bound **open** (either closedness is sound because the value is strictly inside the open enclosure;
  this convention makes `undecided` exactly a union of the open enclosures and decides the rational enclosure ends). An
  extension point `[a, a]` drops out of `under` (empty after the internal normaliser, which drops empty pieces and merges
  overlapping ones; the public `from` raises on empty pieces) and becomes the open `(lo, hi)` in `over`. `union`, `intersect`, `complement` (`(¬over, ¬under)`) and
  `difference` (`(a_under \ b_over, a_over \ b_under)`) act on pairs by the E4.1a total algebra on rational endpoints; the
  pair algebra is the internal primitive and **accepts partial operands** (so decision 8's and/or composition in E4.3 and
  E4.4 acts on it directly). The result is `{kind: 'partial', inside: under, undecided: over \ under}`, both `RealSet`s with
  rational endpoints only (the instance invariant holds), disjoint, with `inside ⊆ truth ⊆ inside ∪ undecided`; an empty
  `undecided` returns the exact set. Internal predicates `contains`, `isSubsetOf` and `equals` return `true | false |
  'undecided'`. **Cost of the deviation from the cluster closure:** a partial result loses every algebraic endpoint of the
  operands, each becoming a band of the stored enclosure's width (≤ 10⁻⁷ for algebraic endpoints); tightness is not claimed.

**Budget units (review 11).** One unit is one E2 `PolynomialWork` unit (weighted coefficient operations). Defaults: **100,000**
for comparisons and set operations, **5,000,000** (E2's default) for `algebraicRoot` and for `fromJSON` reviver validation.
`{maxWork}` covers *all* work of that call: factoring, irreducibility checks, isolation, the bracket and comparisons; the error
type follows the phase that ran out (construction, validation and revival: `EndpointBudgetError`; a comparison inside a set
operation: `RealSetComparisonError`). The algebraic extension wraps the core `WorkCounter` in an adapter that throws
`PolynomialWorkExceeded` internally and converts it to `null` at its boundary. Calibration check: the epic's
computational-acceptance fixtures decide under the defaults.

**Public behaviour and budgets.** The class methods `union`, `intersect`, `difference`, `complement` and the predicates
`contains`, `equals`, `isSubsetOf` keep their `RealSet`/`boolean` signatures and take an optional `{maxWork?: number}` last
argument (as do `from`, `interval` and `fromJSON`, so a set built or revived with a large budget can be revived again); the
mutable counter is never public. On an undecided comparison they throw `RealSetComparisonError extends RangeError` with
`name`, `code: 'undecided-comparison'`, the two endpoints as strings and the work used. A construction-budget failure is the
named `EndpointBudgetError extends RangeError` (`code: 'budget'`); internal callers use variants that return `limit`.

**Algebraic endpoint (`symbolicjs/inequalities`; decision 1 amended).** `AlgebraicEndpoint` is `{kind: 'algebraic',
coefficients: bigint[] (ascending), index}`: a **primitive irreducible integer polynomial of degree ≥ 2 with positive leading
coefficient** and the 0-based index of the root among its distinct real roots in increasing order. Constructor
`algebraicRoot(coefficients, selector, options?)`: `coefficients` is an ascending list of integer `bigint`, `number` or
decimal strings; `selector` is **exactly one of** `{index: k}` (the k-th distinct real root of the input polynomial) or
`{isolating: [lo, hi]}` (rational closed interval holding exactly one distinct real root of the input, with `f(lo) = 0` or
`f(hi) = 0` handled explicitly; zero or two or more roots is a `RangeError`, never a selection); it returns a
`RealSetEndpoint` (a rational when the root is rational). It factors the input over ℚ with the budgeted `factorRational`,
picks the irreducible factor `g` that vanishes at the selected root (distinct irreducibles share no root, so exactly one),
obtains the index by `isolateRealRoots(g)` (ascending) and matching the interval that holds the selected root, and computes
the stored bracket as `refineRootInterval(g, isolateRealRoots(g)[index], 10⁻⁷)` at construction under the construction
budget, **a function of the canonical form only** (never a refinement of the caller's isolating interval), so equal endpoints
from different descriptions, and a revived endpoint, have identical `enclosure()` and therefore identical work and partial
bands (so `enclosure()` is total). Running out of budget is an `EndpointBudgetError`, never a non-canonical form. Two descriptions of one root
(`x² − 2` and `(x² − 2)(x − 5)`) give the same endpoint. `sameValue` is structural (same coefficients and index).
`enclose(width, work)` bisects the stored interval's root by the certified sign. `toString()` is
`root(x^2 - 2, 1)≈1.414214` (polynomial, 0-based index, bracket midpoint; the digits are **not certified** and labelled so in
the docs), `toTex()` analogous, `toJSON()` is `{kind: 'algebraic', coefficients: ['-2','0','1'], index: 1}` (bigints as
decimal strings; the bracket is derived, not stored).

**Install group and revivers (answer to R1-A).** New group `symbolicjs/inequalities` (`inequalitiesDependencies`, subpath
`./inequalities`, in `all`, depending on `algebra` and later `solve`), whose **one** factory `createRealSetEndpoints` owns the
frozen, null-prototype map `math.realSetEndpoints = {algebraic: {create, reviver}}` (E4.1c extends this factory).
`algebraicRoot` and `AlgebraicEndpoint`, `RealSetComparisonError`, `EndpointBudgetError` and `inequalitiesDependencies` are
public exports. `RealSet.fromJSON(json, math, options?)` reads the map with **own-property checks** only when the document
contains a non-core endpoint kind (`'__proto__'` as a kind is an unknown kind); an unknown kind, or a known kind with no
reviver on that `math`, is a `TypeError` naming it. `RealSetEndpointJSON` is an open type; `version: 1` stays (additive kinds).
The reviver validates untrusted input **before** any heavy work: coefficients as decimal-integer strings with a degree bound
(256) and a 4096-bit bound (as the exact-rational reader), then primitive, positive leading coefficient, degree ≥ 2, `index` a
safe non-negative integer, then irreducibility (budgeted) and `index <` the number of real roots (`RangeError`).
`realSetEndpoints` goes through the collision test and `public-api.json`.

**Export status.** `defineExtensionEndpoint` is internal (not in `public-api.json`); the dispatcher tests, the bundle stub and the
type check use the internal path.

**Packaging.** `src/sets/extension.ts` (brand, `WorkCounter`, dispatcher), `src/inequalities/algebraic-endpoint.ts`,
`src/dependencies/inequalities.ts`, `src/entries/inequalities.ts`, `package.json` export, `all`, `public-api.json`,
`module-map.json`, `docs/api.md` (Real sets: algebraic endpoints, budgets, errors), CHANGELOG. `scripts/verify-bundle.mjs`: the
`core RealSet` row now excludes `algebra/real-roots.js`, `algebra/univariate.js`, `algebra/squarefree.js` and
`algebra/root-count.js` and exercises the dispatcher with a core-branded stub and the reviver lookup; a new `inequalities` row
excludes the solvers and the calculus modules, with its own budget.

**Decision 1 amendment (dated 2026-11-29, E4.1b).** The exact algebraic endpoint is the pair (primitive irreducible integer
polynomial of degree ≥ 2 with positive leading coefficient, 0-based index among its distinct real roots), not
(square-free polynomial, isolating interval); the printed bracket is derived from it. The public set operations and
predicates throw `RealSetComparisonError` on a comparison the budget cannot decide (extending decision 1's constructor
`RangeError`); internal operations never throw and return `partial`.

**Acceptance (independent oracles).**
1. The epic's computational acceptance: `-sqrt(2)` and `+sqrt(2)` from `x^2 - 2` are unequal and ordered; the positive root from
   `x^2 - 2`, `(x^2 - 2)*(x - 5)` and `2*x^2 - 4` are equal endpoints and equal sets; one root of a reducible `f` selects the
   right irreducible factor through `isolating`; an `isolating` interval holding two roots, or none, is a `RangeError`.
2. Order against **exact references**: squares and Vieta (`(7/5)^2 < 2 < (99/70)^2`; golden-ratio conjugates; `cbrt(2)` against
   `5/4`); the **exact midpoint of the stored bracket** compared at a small budget is decided (the dyadic livelock regression);
   two brackets sharing a dyadic endpoint are decided; a seeded random family of integer polynomials against an independent
   BigNumber Newton with a certified bound.
3. **Forced budgets (sweep):** concrete close roots `x^2 - 2` and `10^24*x^2 - (2*10^24 + 1)` (a test asserts irreducibility)
   compared at budgets from 0 up to the sufficient value: every outcome is `'undecided'` or the correct order, never a throw
   or `0`, and once decided it stays decided at every larger budget; public operations throw `RealSetComparisonError`.
4. **Partial construction against independent truth:** stub extension endpoints with hidden exact rational values and wide
   enclosures (`'undecided'` below a set budget), including a stub whose value equals another operand's rational enclosure end, and one equal to a rational inside its enclosure: for random operand pairs and each of `union`, `intersect`,
   `difference`, `complement`, the complete cell oracle (every endpoint of truth, `inside` and `undecided`, plus a rational
   strictly inside each cell between consecutive endpoints, and every extension endpoint itself) shows `inside ⊆ truth ⊆
   inside ∪ undecided`, the two disjoint, rational endpoints only, normal-form validated, and the **tightness invariant**
   `undecided ⊆ ⋃ enclosures of the operands' extension endpoints`; a chain a~b, b~c undecided, a<c decided is covered.
5. Determinism and operand order: for `union`, `intersect` and `equals` on the forced-budget fixtures, `(A, B)` and `(B, A)`
   give the same status and the same denoted set and charge the same work; for `difference` and `isSubsetOf` determinism is
   checked by repeated runs and `A \ B` against `A ∩ ¬B` under the pair algebra; single-operand operations run at budget 0 without
   comparing. A soundness oracle covers the three-valued internal `contains`, `isSubsetOf` and `equals`: `true` or `false` only
   when the hidden truth agrees.
6. Dispatcher: a spy shows `enclose` is never called for a strictly disjoint stored-enclosure pair; exact antisymmetry; two
   different stub kinds compare through enclosures; a JSON-shaped endpoint passed to `RealSet.interval` is a `TypeError`; a
   stub is assignable to `RealSetEndpoint` (`test/public-api.types.ts`).
7. Canonical form, JSON and revivers: equal sets built from different descriptions, orders and refinement states have equal
   JSON; the reviver rejects non-primitive, non-irreducible, negative-leading, degree-one, out-of-range, oversized and
   malformed documents, an unknown kind (including `'__proto__'`), an unknown version and a `math` without
   `realSetEndpoints`; a set built with a large `maxWork` revives with the same `maxWork`.
8. **Mutation checks by hand once:** overlapping enclosures treated as equal; a `partial` that drops `undecided`; a bound moved
   the wrong way (`under` moved outward); the enclosure-first rule skipped; a closed-interval stop rule in the rational
   refinement. The bracket's identity across the three descriptions of acceptance 1 and after a JSON round trip is asserted
   (`enclosure()` is identical).
9. Targeted: `test/real-set.spec.ts`, the new `test/real-set-algebraic.spec.ts`, `test/real-roots*.spec.ts`,
   `test/factory-groups.spec.ts`, `test/migration-baseline.spec.ts`, `test/public-api.types.ts` through `npm run typecheck`,
   `npm run build`, `npm run test:bundle`, `npm run test:pack`, then the full gate.

#### E4.1c Certified transcendental constants (revised after review 12)

Scope: a third endpoint kind, `'constant'`, for `pi`, `exp(r)` (so `e = exp(1)`) and `log(r)` for rational `r`, with certified
rational enclosures by exact integer interval arithmetic. It plugs into the E4.1b seam unchanged and is registered in the same
`createRealSetEndpoints` factory (`math.realSetEndpoints.constant`), in `src/inequalities/constant-endpoint.ts`. Review 12
(2026-11-29, on `e016f93`) returned **revise**; the text below folds items 1 to 12. Items 1, 2 and 5 adopt the architect's option
(a) (directed rounding per operation) literally and add a retry-or-null width check; they were implemented without a second pass
because the zero-guard harness of acceptance 7 tests them empirically and independently of this text (recorded here).

**Claim (principles 1, 4, 5).** A constant endpoint denotes one real number; order against any endpoint is decided only by disjoint
certified open enclosures; `sameValue` is `true` only for an identical canonical form. `toJSON` is a function of the representation
(review 9 R1-E); canonicity acceptance covers rationals and algebraic endpoints only.

**Canonical forms and `sameValue` (item 3).** `pi`; `exp(r)`, `r` a reduced nonzero rational with `|r| ≤ 1024`; `log(r)`, `r` a reduced
positive rational other than 1 (numerator and denominator ≤ 1024 bits). `exp(0)` and `log(1)` collapse to the rationals 1 and 0.
`sameValue(a, b)`: `true` for identical forms; `false` for the same name with distinct arguments (exp and log are injective) and for
`pi` against `log(s)` (e^π is transcendental by Gelfond–Schneider, so π ≠ log s for rational s); **`undefined`** for `pi` against `exp(r)`
(whether ln π is rational is open) and `exp(r)` against `log(s)` (open without Schanuel), so equality there falls to the
comparator. Against rational and algebraic endpoints the dispatcher's comparator is used (option (a) of item 10, recorded: `equals`
terminates by value, because `pi`, `exp(r)` (r ≠ 0) and `log(r)` (r ≠ 1) are transcendental by Lindemann–Weierstrass and
Hermite–Lindemann, but can throw `RealSetComparisonError` at the budget). "Terminates by value" is a theorem only against rational and
algebraic endpoints; for `pi`/`exp` and `exp`/`log` pairs it rests on the values actually differing and ends `'undecided'` otherwise.
Not representable (typed `RangeError` naming the supported names): `log` of an algebraic number, `q·log r`, sums, `atan`, `sqrt(r)·pi`;
a consumer (E4.4) must return `unsupported`, never an approximation. An extra argument to `'pi'` or `'e'` is a `TypeError`.

**Enclosure arithmetic (items 1, 2; principles 1, 5, 8).** Working numbers are intervals `[lo, hi]` of `BigInt` scaled by `2^p`, and
**every operation rounds outward**: addition is exact; multiplication or division by a rational constant `n/d` uses `floor` for the new
`lo` and `ceil` for the new `hi` (sign-aware); interval multiplication (the `exp` squarings) takes the four products and floors the
minimum, ceils the maximum, and is correct for intervals that contain zero. Containment of the true value therefore holds **by
construction** for every `p`, with no guard-bit accounting; precision only affects width.
- `atan(1/n)`: terms `t_{j+1} = t_j / n²`, contribution `t_j/(2j+1)` with alternating signs, truncated when `t_j.hi < 1` (one unit),
  remainder bounded by the first omitted term `ceil(t_{N+1}.hi/(2N+3))`, added as `±` (sound for a strictly decreasing alternating
  series). `pi = 16·atan(1/5) − 4·atan(1/239)` (Machin).
- `exp(x)`, `|x| ≤ 1/2`: `t_{j+1} = t_j·x/(j+1)`, remainder `2·|t_{N+1}|` bound (Taylor: `e^ξ < 2`, `|x| ≤ 1/2`). General `r`: the smallest
  `k ≥ 0` with `2|r| ≤ 2^k`, `exp(r) = exp(r/2^k)^(2^k)` by `k` interval squarings (interval squaring floors the low product and ceils the
  high one).
- `log(r)`: unique integer `k` with `2^(2k−1) ≤ r² ≤ 2^(2k+1)` (so `m = r/2^k ∈ [1/√2, √2]`; `k` is unique because `√2` is irrational; tested
  exactly by integer powers), `x = (m−1)/(m+1)` with `|x| ≤ 3 − 2√2 < 1/5`, `log r = k·log 2 + 2·atanh(x)`, `log 2 = 2·atanh(1/3)`,
  `atanh(x) = Σ x^(2j+1)/(2j+1)` truncated when the term's `hi < 1` unit, remainder `≤ |t_{N+1}|/(2N+3)·(1/(1−x²))` bounded with `25/24` for
  `|x| ≤ 1/5` and `9/8` for `1/3`.
- **Working precision** `p ≥ ⌈log₂(1/w)⌉ + magnitude bits (exp(r), r > 0: ⌈1.4427·r⌉) + k (squarings) + ⌈log₂ |k_log|⌉ + 16`, the multiplier
  `16` (Machin) and `|k|+2` (log) being covered by the `⌈log₂⌉` and constant terms. **After computing, `hi − lo ≤ w` is checked exactly**; on
  failure retry with `p += 32` (deterministic, charged) up to the cap, then `null`. The dispatcher is never handed an over-wide interval.
- **Strictness:** the closed bound `[lo, hi]` contains the value and, because the value is transcendental and the ends are dyadic
  rationals, strictly (the ends are returned as the open interval). Tiny values (`exp(−1000)`) may have `lo = 0`: sound, strict and ordered
  correctly against the rational 0.
- **Reach and the 4096-bit cap:** `normalizeRational` bounds the ends to 4096 bits, so an enclosure needs `magnitude bits + p ≤ 4096`
  (reachable width about `2^−(4096 − guard − magnitude bits)`); beyond it `enclose` returns `null` (`'undecided'`), never throws. The
  dispatcher's own cap is on the width's denominator, not on the ends.
- **Work (item 4):** `L` units for an add, shift or division of an `L`-limb (64-bit) number by a word-size integer; `L·M` units for an
  `L×M` multiplication or division; charged **before** each operation; the first `false` stops and `enclose` returns `null`. No cache across
  calls (each call recomputes from the canonical form, so work is identical fresh or reused). Calibration is measured and recorded (`pi`
  at 4096 bits is above the 100,000 comparison default; the acceptance fixtures decide under the defaults).
- `enclosure()` is the stored 10⁻⁷ enclosure computed at construction (a function of the canonical form), under the construction budget.

**API (items 7, 9, 11).** `transcendentalConstant('pi' | 'exp' | 'log' | 'e', argument?, {maxWork?})` (`'e'` is `exp(1)` and serialises
identically), `argument` read by the shared exact reader, returning a `RealSetEndpoint`. The shared construction-budget error is renamed
**`EndpointBudgetError`** (`code: 'budget'`, no alias; unreleased, so free) everywhere (E4.1b text included). Printing `pi`, `exp(1/2)`,
`log(2)` with `≈` digits (not certified); `toJSON` has the fixed key order `kind`, `name`, then `argument: {numerator, denominator}` (decimal
strings), which the dispatcher's canonical key and same-key `0` shortcut compare. The reviver checks the exact key set per name (`pi` has no
`argument`), names by strict equality against a fixed list (`'__proto__'` is unknown), the grammar `-?(0|[1-9]\d*)` and a positive denominator,
the bit and `exp` bounds before any heavy work, **rejects** a non-reduced argument (`RangeError`), and rejects `exp(0)`, `log(1)` and
`log(r ≤ 0)` (a reviver must not return a core endpoint).

**Revival budget fix (item 8, an E4.1b defect).** `RealSet.fromJSON` passes its `WorkCounter` to every reviver and each reviver charges it
(the algebraic reviver through its `PolynomialWork` adapter), so `{maxWork}` covers the whole call; test: a multi-endpoint document against a
total budget.

**Acceptance (independent oracles).**
1. **Zero-guard harness (items 1, 5):** an internal `seriesEnclosure(name, argument, precisionBits, terms)` that applies the outward rounding with **no guard bits and
   a fixed term count**, swept over `p` in 8..64 and `N` in 1..6 for every series (`atan(1/5)`, `atan(1/239)`, `atanh(1/3)`, `exp(x)`, the `k`
   squarings, `k·log 2` with large `|k|`): the oracle value (a separate `create(all, {number: 'BigNumber', precision: 130})` instance, treated as the interval
   `v ± 10^−110`) must lie strictly inside `(lo, hi)` (an overlap is inconclusive, not a pass). Dropping a remainder, flipping its side, using `lo²` for
   the high end, or not scaling by `|k|` fails for some `(p, N)`.
2. **Public `enclose` against the oracle:** a seeded family of arguments (`1/2`, `2`, `10`, `1/1000`, `123456/789`, `-3/2`, `7/3`, `log(1 + 10^−30)`, `log(2^k)` with
   `x = 0`, `log(140/99)` and `log(99/70)` on both sides of `√2`, `exp(±1000)`): value strictly inside, width ≤ requested from 10⁻⁷ to 10⁻⁶⁰ and
   width ≥ w/2^g (a wasted-precision check, `g` stated), widths near the 4096-bit reach return `null`, never throw.
3. **Order against exact references:** `69/100 < log 2 < 7/10`, `pi` between `31415926/10^7` and `31415927/10^7`, `exp(1)` between `2718281/10^6`
   and `2718282/10^6`, `pi` against `22/7` and `355/113`, `log(2)` against `sqrt(2)`, `exp(1)` against `log(15)`, in both argument orders under the defaults.
4. **Equality discipline and close pairs:** `sameValue` unit tests (`pi`/`exp` and `exp`/`log` are `undefined`, `pi`/`log` is `false`, same name distinct argument
   `false`, identical `true`); `'e'` and `exp(1)` have identical JSON; `exp(0)` and `log(1)` are the rationals; close pairs ordered with enough work and `'undecided'`
   with little, never `0`: `pi` against `exp(11447298858494/10^13)` (about 10⁻¹³ apart, same kind), a close `exp`/`log` pair, `log(1 + 10^−30)` against
   `log(1 + 2·10^−30)` (`equalEndpoints` is `false` with no comparison, the order decided at round 3), `pi` against `3141592653589793/10^15`; `equals` between sets
   differing only in `log(2)` against a very close algebraic endpoint (terminates by value, may throw `RealSetComparisonError` at a tiny budget).
5. Budget sweep (monotone, never a throw or `0`), public operations throw `RealSetComparisonError`, construction and revival respect `maxWork` including the
   multi-endpoint revival total.
6. Sets: `RealSet.interval(log(2), pi)`, unions and complements with algebraic endpoints, the stub cell-oracle machinery with real constants (values known to 100 digits),
   operand-swap determinism, JSON round trip through `fromJSON(json, math)`; reviver hardening (extra keys, unknown name, argument grammar, signs, non-reduced, bounds,
   `'__proto__'`).
7. **Mutation checks by hand once** (against the zero-guard harness and the public paths): an inward final rounding step, a dropped remainder, `sameValue` that treats
   `log(2)` and `log(3)` as the same, and `sameValue` returning `false` across `pi`/`exp`.
8. Packaging: `transcendentalConstant`, `ConstantEndpoint`, `ConstantName` in `src/entries/inequalities.ts` and `public-api.json`, `module-map.json`, `docs/api.md`, CHANGELOG,
   `docs/algorithm-sources.md` (Machin, the three remainder bounds, Lindemann, Hermite–Lindemann, Gelfond–Schneider), `math.realSetEndpoints.constant` asserted in
   `test/factory-groups.spec.ts` (no new `math.*` name), `test:pack` importing `transcendentalConstant`; the `core RealSet` bundle row also excludes
   `inequalities/constant-endpoint.js`, and the `inequalities` row is re-baselined against the stated expected delta (about +10 KB) with 10% headroom; `test:benchmark` run
   (series cost is performance-sensitive).
9. Targeted: `test/real-set-constants.spec.ts`, `test/real-set-algebraic.spec.ts`, `test/real-set.spec.ts`, `test/factory-groups.spec.ts`, `test/migration-baseline.spec.ts`,
   `test/public-api.types.ts` through `npm run typecheck`, `npm run build`, `npm run test:bundle`, `npm run test:pack`, `npm run test:benchmark`, then the full gate.

### E4.2 `domainOf` (revised after reviews 13 and 14)

Review 13 (2026-11-29, on `0d19083`) returned **revise**: the claim must rest on an allowlist that this module owns, function meaning must
have one owner (the registry), and the shared primitive must be one multi-polynomial sign chart on one budget. This text answers all seven
items; items 1 to 3 go back for a focused second pass.

Scope: `domainOf(expression, variable, options?)` and the shared **sign chart** primitive (E4.3 reuses it) in `symbolicjs/inequalities`:
`src/inequalities/sign-chart.ts`, `src/inequalities/domain.ts`, `src/inequalities/results.ts`, the registry `domain` facet
(`src/core/domain-facets.ts`, wired like the derivative facets), and the factory `domainOf` (`customFactory('domainOf', ['symbolic'])`).

**Claim (principles 1, 4, 5, 6, 7).** `value` is exactly the set of real `x` at which `expression` has a defined real finite value, **as the
mathematical value under MathJS principal branches** (so `x^(1/2)` has domain `[0, ∞)`, an odd root on a `predictable` instance has every real number, `exp(1000)` is finite, parameters are real); it is not a
statement about binary64 evaluation. Anything outside the allowlist below that depends on the target is **declined**, never assumed total. A hole
stays a hole (`x/x` excludes 0). A condition without an occurrence of the target is a condition, not part of the set; the value is claimed only for
parameter values that satisfy the conditions.

**Allowlist walk (item 1; the module does not rely on `definedness`).** The walker owns its traversal and produces obligations itself:
- `ConstantNode` with a finite real value read by the exact reader; `SymbolNode` that is the target, a parameter (any other symbol that is not a
  configured constant), or one of the real constants `pi`, `e`, `tau`, `phi`, `SQRT2`, `SQRT1_2`, `LN2`, `LN10`, `LOG2E`, `LOG10E`; `i`, `Infinity`,
  `NaN`, `null`, booleans, strings and every other configured name are declined (`unsupported-node`); `ParenthesisNode`;
- `OperatorNode` `add`, `subtract`, `unaryMinus`, `unaryPlus`, `multiply` (no obligation), `divide` (obligation `nonzero(denominator)`), `pow`;
- `FunctionNode` whose `fn` is a `SymbolNode` of a registry entry **that has a `domain` facet** and an allowed arity.
Every other node type that depends on the target (`ConditionalNode`, `RelationalNode`, `ArrayNode`, `FunctionNode` with a non-symbol `fn`, `RangeNode`,
`AccessorNode`, …) is `unsupported 'unsupported-node'`; one that does not depend on the target is declined as well (`true ? x : 1/x` and `1 < x < 2` are
never silently ℝ).
- **`pow(u, v)`:** the exponent is read with the exact rational reader, never by binary64 evaluation (no proof step by evaluating the caller's nodes).
  Exact integer: no obligation, and `nonzero(u)` when negative (`0^0` is 1 in MathJS, so `x^0` has no obligation); exact non-integer rational: `nonnegative(u)`,
  and `positive(u)` when negative; a constant positive base with a target-dependent exponent (`2^x`, `e^x`) is total; every other exponent (`pi`, `sqrt(2)`,
  a symbol, a target-dependent exponent of a non-positive-constant base) is `unsupported 'unsupported-function'`.
- **Registry `domain` facet (item 2).** `FunctionSemantics.domain?: DomainFacet = (args, helpers) => {obligations: SymbolicPredicate[]} | {unsupported:
  'trigonometric' | 'unsupported-function'}`, with `helpers = {nodes, predicates}`, validated in `freezeFunction` like the derivative facet; the default table
  (`DEFAULT_DOMAIN_FACETS`, one owner) is merged by `withFacets`. A call whose registry entry lacks the facet (an overridden `cosh`, a custom function) is
  `unsupported 'unsupported-function'`. Defaults: total (no obligation, one argument) `sin cos exp atan sinh cosh tanh asinh abs sign cbrt square cube erf
  expm1 acot` and `atan2` (two arguments); `sqrt(u)` and `nthRoot(u)` (one argument) `nonnegative(u)`; `nthRoot(u, n)` with a literal integer `n`: even `n` →
  `nonnegative(u)`, negative `n` also `nonzero(u)`, odd positive none, a non-integer or non-literal degree declined; `log(u)`, `log10`, `log2` `positive(u)`; `log(u, b)`
  `positive(u)`, `positive(b)`, `nonzero(b − 1)`; `log1p(u)` `positive(u + 1)` (one argument; two arguments declined); `asin(u)`, `acos(u)` `nonnegative(1 − u²)`;
  `acosh(u)` `nonnegative(u − 1)`; `atanh(u)` `positive(1 − u²)`; `asec(u)`, `acsc(u)` `nonnegative(u² − 1)`; `cbrt` with a second argument declined; `tan`,
  `sec`, `csc`, `cot`, `coth`, `csch`, `sech` `unsupported 'trigonometric'`; every arity outside the stated one is declined. **Divergence from `definedness`
  recorded:** this table is the owner of "defined" for E4; `differentiate`'s conditions keep using `definedness` (so `differentiate('atanh(x)')` carries the
  facet's own requirement through its derivative facet, not this one); aligning the two is the follow-up of the E3 facets, owned by E4.5.
- **Obligations on the target** must be polynomials in the target with exact rational coefficients, read through `algebra.polynomial` with no residual
  requirement, **after clearing denominators by a positive scale only** (the unnormalised polynomial is kept, so `positive(1 − x²)` is not turned into
  `positive(x² − 1)`); a non-polynomial obligation (`positive(sin(x))`, a rational function) is `unsupported 'unsupported-function'` (E4.3 lifts the rational
  case by `R(p/q) ⇔ R(p·q) ∧ q ≠ 0`, E4.4 the monotone cases, and their acceptance updates these declines); a second free symbol in the coefficients is
  `unsupported 'parametric-endpoints'` (decision 7, including when the assumptions would decide it: recorded as a narrowing); an obligation of degree 0 in the
  target (`sqrt(x − x + y)`) is a target-free condition. `domain: 'complex'` is `unsupported 'complex-domain'` (a dated amendment to decision 5 adds this reason).

**Shared sign chart (item 3; principles 1, 3, 8).** `signChart(polynomials, work)` takes the integer polynomials of all target obligations and returns a chart that
is built **once, on one `WorkCounter` shared by every step of the call** (reading, factoring, isolation, endpoint construction):
1. Normalise each polynomial to its primitive positive-leading form only to **deduplicate** (canonical order by that form, never by names), keep the original
   unnormalised polynomial for sampling.
2. Factor the square-free product once (`factorRational` under the shared budget), isolate all distinct real roots of the product (`isolateRealRoots`, ascending,
   certified disjoint intervals; consecutive intervals can share a non-root endpoint, and a non-exact interval's ends are not roots), and build **one canonical
   endpoint per root** from the factorisation (an exact rational, or an algebraic endpoint `(irreducible factor, index)`; a non-exact interval does not itself
   certify an irrational root, the factorisation does).
3. For each open cell take the sign of every original polynomial at an exact rational sample (`lower₀ − 1` or `0` with no real root, the midpoint of
   `(upper_i, lower_{i+1})`, `upper_last + 1`; each lies strictly between its two bounding roots). For each root record which polynomials vanish there
   (`countRealRootsIn` on a non-exact isolating interval, an exact evaluation at an exact root) and give the others the sign of the adjacent cell; a root belongs
   to a set exactly when the relation admits 0 for that polynomial's vanishing and sign.
4. Assemble the answer set **once** from a predicate over the sign vectors, building the pieces **directly in the certified order** (cells and roots alternate;
   maximal runs of members become pieces, a root excluded between two members stays a hole) with an internal normal-form constructor that performs **no endpoint
   comparison**; the pieces are validated against the normal-form validator in tests. Obligations are therefore never compared with each other and an
   undecided order cannot occur.
5. Budget: exhaustion of the shared counter, `PolynomialWorkExceeded`, `EndpointBudgetError`, the factor limits (`factor-primes`, `factor-combinations`,
   `hensel-steps`), size bounds (degree above 256, coefficients above 4096 bits: `unsupported 'unsupported-function'` with the bound named) and the algebra
   reader's own limits are each mapped to `{kind: 'limit', limit}` with the exhausted kind and phase, or to the stated `unsupported`; a result is never a partial
   set. The primitive takes polynomials only and calls neither `domainOf` nor `solveInequality`. The single-polynomial `polynomialSignSet(p, relation)` is a thin
   wrapper over the chart (so E4.3's `p/q` reduction reuses it unchanged). Constant and zero polynomials follow their sign; zero polynomial: ℝ for `zero`,
   `nonnegative`, `nonpositive`, ∅ otherwise.

**Result, conditions, options (items 5 and 6; principles 1, 7).** `results.ts` defines `SetResult = {kind: 'set', target, value: RealSet, conditions, assumed?,
steps?} | {kind: 'partial', target, inside, undecided, reason} | unsupported | limit` (decision 5; `domainOf` never returns `partial` in E4.2) and the narrower
`DomainOfResult`. `unsupported` carries the reason and the offending node or function name; `limit` names the exhausted kind and phase (`limit` is chosen over
`undecided-order` because no order is ever undecided here). Target-free obligations go through `predicateToCondition`: **proven under the caller's assumptions
they are dropped, disproven they give `value: ∅`** (`x/0`, `x*log(-1)`: the expression is undefined everywhere, unlike `differentiate`'s `unsupported`), otherwise a
condition. Default `conditions` mode is `'generic'`, which moves only **target-free** `nonzero`/`zero` conditions to `assumed`; holes and poles never leave the
set (`x/x` is ℝ∖{0} in both modes). `assumptions` that mention the target are rejected (`TypeError`: use `interval`); `interval?: RealSet` intersects the result.
Options `{assumptions, conditions, domain, diagnostics, limits: {work}, interval?}`, validated; `limits.work` is the single budget in `PolynomialWork` units
(default 5,000,000). Diagnostics are one step per obligation in **canonical order** (not the expression walk, because obligations are deduplicated and sorted),
then the assembly. An **internal entry** `domainOfNode(node, variable, host, work)` returns the set plus conditions on a caller's counter for E4.3 and E4.4 (decision 3
requires every E4.4 chain to intersect it).

**Acceptance (independent oracles).**
1. Fixtures with hand-derived answers: `1/(x-1)` is ℝ∖{1}; `sqrt(4 - x^2)` is `[-2, 2]`; `log(x^2 - 1)` is `(-∞, -1) ∪ (1, ∞)`; `asin(x/2)` is `[-2, 2]`; `x/x` is ℝ∖{0};
   `1/(x - x)` and `x/0` are ∅; `1/(x^2 - 2)` excludes `±√2`; `sqrt(x^3 - 2)` is `[∛2, ∞)`; `sqrt(x) + sqrt(1 - x)` is `[0, 1]`; `x^(1/3)` is every real number on a `predictable` instance; `x^(-1/2)` is
   `(0, ∞)`; `x^0` is ℝ; `2^x` and `exp(x)` are ℝ; `acosh`, `atanh`, `log1p`, `asec` edges; `nthRoot(x)` is `[0, ∞)`, `nthRoot(x, 3)` is ℝ, `nthRoot(x, -2)` is `(0, ∞)`, `nthRoot(x, 2)` is `[0, ∞)`.
2. **Known answers by construction** (independent of Sturm): products of rational linear factors and `x² − d` for non-square `d` with known roots and a hand-computed expected set for
   each relation; checks that each algebraic endpoint's polynomial divides the obligation's polynomial and that closedness matches the relation; a seeded family of random such products with the
   expected set computed from the known roots by exact rational comparison.
3. **Declines (item 1 fixtures):** `true ? x : 1/x`, `1 < x < 2`, `[x]`, `x + i`, `x^(0.1+0.2-0.3)` (read exactly as `x^0`: ℝ, not `x ≥ 0`), `x^((2^53+1)/2)` (exact non-integer: `x ≥ 0`), `x^pi`, `x^y`,
   `nthRoot(x, n)`, `nthRoot(x, 1.5)`, `cbrt(x, true)`, `log(x, x)` (a rational obligation: declined, not parametric), `log1p(x, 2)`, `tan(x)` (`trigonometric`), `floor(x)`, `f(x)`, `sqrt(a - x)`
   (`parametric-endpoints`), `domain: 'complex'`; an instance with an **overridden `cosh` or `atanh` entry** is declined; parsed and constructed nodes agree; `log(y)*x` is ℝ with `positive:y`,
   and with `assumptions: ['y > 0']` has no condition; a mention of the target in `assumptions` is a `TypeError`.
4. **Order and rename invariance under a tight budget:** the status (`set` or `limit`) and, on success, the set are unchanged by renaming the variable and by permuting the obligations
   (`sqrt(x)+sqrt(1-x)` against `sqrt(1-x)+sqrt(x)`); the same budget gives the same `limit`; a larger budget succeeds; outcomes are monotone in the budget; one call's budget covers reading,
   factoring, isolation and endpoints (a budget that covers only isolation is a `limit`).
5. Float cross-check as an oracle only (finite real evaluation in binary64 agrees with membership at rational samples at least `1e-6` from every endpoint, skipping overflow); a result round-trips
   through `RealSet.fromJSON(json, math)`; results are frozen and inputs not mutated.
6. The primitive alone: every relation on `x^2 - 2`, `x^4`, `(x-1)^2*(x+1)`, `x^5 - x - 1`, `1 - x^2` (sign preserved), the zero, constant and no-real-root polynomials, several polynomials sharing roots,
   and a forced small budget returning `limit`; the assembled sets pass the normal-form validator with no endpoint comparison made (a spy on the comparator).
7. **Mutation checks by hand once:** `primitivePart` sign normalisation of the sampled polynomial, binary64 exponent reading, generic mode moving a target exclusion out of the set,
   accepting `ConditionalNode`, sampling at a root-interval end, and omitting the `tan` pole.
8. Packaging: `domainOf`, `SetResult` types, `DomainOfOptions`, the `domain` facet type in `src/entries/*` and `public-api.json`, `module-map.json`, `docs/api.md`, CHANGELOG, factory-group
   names, `test:pack` import, bundle rows (`core RealSet` excludes the new modules, `inequalities` re-baselined), the registry facet tests (`test/symbolic-context.spec.ts` style).
9. Targeted: `test/domain-of.spec.ts`, `test/sign-chart.spec.ts`, `test/real-set*.spec.ts`, `test/symbolic-context.spec.ts`, `test/factory-groups.spec.ts`, `test/migration-baseline.spec.ts`,
   `test/public-api.types.ts` through `npm run typecheck`, `npm run build`, `npm run test:bundle`, `npm run test:pack`, then the full gate.

**Folds from review 14 (second pass: proceed with folds, items 1 to 14; binding over the E4.2 text above where they differ).**
1. `nthRoot(u, n)`: `n` is an integer read by `exactRationalValue` (so `-2`, parsed as `unaryMinus(2)`, works); **`n = 0` is a disproven target-free obligation (∅)**
   (MathJS throws "Root must be non-zero"); even `n` gives `nonnegative(u)` (and `nonzero(u)` when negative), odd negative `n` gives `nonzero(u)`, odd positive none.
2. Obligations are `(relation, sign-preserving polynomial)` pairs deduplicated only on exact equality (`positive(1 − x²)` and `positive(x² − 1)` are different); the primitive
   positive-leading form is used only to deduplicate the polynomials whose roots are isolated.
3. Endpoint mechanism: each isolating interval maps to (irreducible factor `g`, index): `g` is the unique factor that changes sign across the interval's non-root ends, or vanishes at an
   exact root; the index is the count of `g`'s roots below (`rootsAtMost`); an internal export `canonical(g, index, work)` of `algebraic-endpoint.ts` builds the endpoint with `g`'s isolation
   cached per factor and **`algebraicRoot` is never called** (it re-isolates and takes its own budget); `AdapterWork` moves to a shared internal module.
4. **Factor each distinct primitive polynomial once** in canonical order (not the product, which would make recombination search all modular factors together), merge the irreducible factors by
   exact equality, isolate the product of the distinct irreducibles once; the vanishing sets are read from the factor lists exactly (no `countRealRootsIn`). The 256-degree and 4096-bit bounds apply to
   each obligation polynomial and each irreducible factor.
5. The `interval` option runs through `operate` with an internal `work: WorkCounter` parameter that receives the call's counter; an undecided comparison there (E4.1c constants against algebraic
   endpoints) gives `partial` with `reason: 'undecided-order'` (decision 1 permits it); "never partial in E4.2" and "no order is ever undecided" apply to the sign chart only, and a tight-budget fixture with a
   `pi` interval endpoint is added.
6. Reading: `algebra.polynomial` enforces structural limits (nodes, depth, degree, monomials) but takes no work counter; the sparse-to-dense conversion and the denominator clearing charge the shared
   counter, and the view's structural limits map to `limit` with phase `read`; acceptance 4 is read accordingly.
7. Named constants (`pi`, `e`, `tau`, `phi`, `SQRT2`, `SQRT1_2`, `LN2`, `LN10`, `LOG2E`, `LOG10E`, and `E`, `PI`) are accepted only when `semantic-engine.ts` `#namedConstant` accepts them (not shadowed, and
   the lookup equals the standard value); "constant positive base" is an exact positive rational or a standard positive constant, not list membership; fixtures: overridden `pi` and `pi^x`.
8. `coth`, `csch`, `sech` have no registry entries: register them as domain-only entries (like `DERIVATIVE_ONLY_FUNCTIONS`), `coth` and `csch` requiring `nonzero(u)` and `sech` total; their
   `unsupported 'trigonometric'` row is removed (hyperbolic functions are not trigonometric).
9. Target-free obligations form the condition on the **reduced polynomial** (`0`, `y`), not the original subexpression (`x − x`); a target-free coefficient that is not rational (`sqrt(x − pi)`,
   `x − sqrt(2)`, `x*log(2) − 1`) is `unsupported 'unsupported-function'` with the named cause in the message; a fixture each.
10. Facet output: accepted predicate kinds are `positive`, `nonnegative`, `nonzero`, `negative`, `nonpositive`, `zero`; a `defined(...)`, any other kind, a malformed result or a throw from a custom facet
    is declined as `unsupported 'unsupported-function'` naming the function (a malformed facet shape is a `TypeError` at registration, as for derivative facets); `freezeFunction` copies `domain`.
11. Acceptance: `log(x, x)` is `(0, 1) ∪ (1, ∞)` (fixture 1) and `log(2, 1/x)` is the rational-obligation decline; the float oracle skips cases where the exact reading differs from binary64 by convention
    (`x^(0.1+0.2−0.3)`); MathJS conventions recorded with fixtures: `0^0 = 1`, `atan2(0, 0) = 0` (`atan2(x, x)` is ℝ), `acot(0) = π/2` (`acot(x)` is ℝ); arities: `add` and `multiply` n-ary, `subtract`, `divide`
    and `pow` exactly 2, the unary operators exactly 1 (a constructed n-ary case is added); a `pow` exponent and every function argument are walked for their own obligations (`2^(1/x)` needs `x ≠ 0`).
12. **Divergence from `definedness`, pinned by tests (principle 4):** it reads the `pow` exponent through binary64; `acot`, `acosh`, `atanh`, `asec`, `acsc`, `log1p` are opaque `defined(node)` there; `nthRoot` with an odd
    negative degree has no `nonzero(u)`; `atan2` has no requirement. Each is a test showing the two answers differ and why. The review-record row lists `complex-domain` **and** `unsupported-node` as the decision 5 amendment.
13. The `domain-facets.ts` module is imported by `registry.ts`, so it lands in every row that includes the registry; the expected delta is stated and the `core` and dependent rows are re-baselined.
14. E4.3's `R(p/q) ⇔ R(p·q) ∧ q ≠ 0` uses the multi-polynomial chart over `[p, q]` (one chart, no intersection), not the single-polynomial wrapper, which is a thin convenience only; size bounds are reported as a `limit`
    with phase `size` (`polynomial-degree`, `coefficient-bits`), not as `unsupported-function`.
Assumption recorded: a MathJS-level override (`math.import({cosh: f}, {override: true})`) that leaves the registry unchanged is not detected; the registry is the declared meaning, the same caller contract as the sign and
derivative facets.

#### E4.2 exact exponent follow-through

The 0.14.0 cross-check found that polynomial projection could round a power
exponent after the original domain walk had read it exactly.

- Principles 1, 3, 4, 5. Before a target-dependent guard is sent to the polynomial engine, walk its AST under the same work counter. Read each power exponent exactly under the same literal policy as the original walk. For an exact safe integer rebuild the exponent as that integer before projection. Decline a fractional or undecided exponent before a polynomial projection could turn it into an integer. Leave the original domain obligations intact, including masks in the original exponent subtree, and carry the original guard into diagnostics. Tests pin [−∞,4] with the cancellation-derived exponent one, reject x=2 as an asserted valid point for the fractional guard, and check an exactly canceling decimal exponent zero and an ordinary algebraic sqrt domain.
- Principles 2, 4, 6, 7, 8. Reuse the public domain sign-chart and option contracts. Charge guard preparation to the same counter and distinguish exhausted work from unsupported polynomial structure. Keep shared E4 inequality, E6 limits/singularities and E7 domain callers consistent. Own only domain.ts, related tests and roadmap/provenance, with focused domain and integration regression and the full gated commit.

**Review disposition (2026-11-30).** Architect E4.2 approved revision
`b5c429a472c1` with folds for bottom-up normalization, charged exact reads,
intact original masks, and a separate exact-degree limit. The exponent-one
fixture gives `(-Infinity, 4]`. The shared inequality reader already requires
exact integer exponents and retains original masks.

### E4.3 Polynomial and rational inequalities

**Claim and contract (principles 1, 4, 5, 7).** `solveInequality(input, target, options?)` returns the real points
in the common original domain of all operands where the comparison formula holds. It accepts exact rational
functions, comparisons `< <= > >= == !=`, relational chains and nested `and`/`or`. A chain means conjunction
of consecutive pairs. An undefined operand excludes the point even when another operand decides the Boolean
value. Malformed comparison syntax and constant targets throw TypeError. Non-rational target-dependent terms
decline, with the existing `trigonometric` reason for tan. Use the `domainOf` options and `SetResult` contract
with `InequalityOptions` and `InequalityResult` aliases. The caller may restrict the domain with `interval`.

**Exact reader and guard (principles 1, 5, 8).** In `src/inequalities/solve-inequality.ts` and a private reader,
walk arithmetic ASTs as pairs of integer polynomials N/D, using existing univariate arithmetic and exact
literal reading. Charge one shared counter for traversal, pair arithmetic, guards, chart, verification and clipping.
Bound intermediate degree at 256 and coefficients at 4096 bits. Read a power exponent exactly from its rational
pair when both polynomials are constant and the denominator is nonzero. Decline nonintegral or variable
exponents. Preserve operand masks even for exponent zero. For division by U/V or a negative power of U/V,
record U != 0 while retaining inherited masks. A zero divisor produces an empty domain. For example,
`1/(1/x)>0` gives N=x and D=1, with x != 0 inherited from the inner division. N·D is positive exactly when the
original ratio is positive on that domain. For any relation use N·D against zero, with all original masks
conjoined. This exact construction implements this chapter's portion of decisions 4 and 8.

**Boolean evaluation and parameters (principles 1, 3, 4, 7, 8).** Extend the internal sign chart to accept a Boolean
formula over atomic obligations, retaining the existing conjunction entry point for `domainOf`. Factor and isolate
the distinct polynomials together, then evaluate the formula over certified signs in every cell and at every root.
Gather domain guards before pruning truth. A constant true disjunct or false conjunct dominates an unavailable
comparison only once every original operand's domain is known. An unresolved parameter comparison depending on
the target is `parametric-endpoints`. Target-free relational leaves may be discharged via exact evaluation or
the existing predicate API. A remaining conjunctive target-free relation becomes a condition. A remaining
unresolved disjunct declines with `parametric-endpoints`. Generic mode can move eligible domain exclusions into
`assumed`, while guards representing relation truth stay explicit. Use structural keys and deterministic traversal
for equivalent Boolean child order. Clipping may give `partial` when endpoint order is undecided and no conditions
or assumptions survive in the result. Otherwise return a typed limit because the partial shape cannot carry them.

**Verification (principles 1, 3, 5, 8).** Before clipping, independently evaluate the original arithmetic AST and Boolean
formula at the sign chart's exact rational cell samples and rational boundary points, including gaps and an
empty result. Compare resulting membership with the emitted chart pieces. Exact point evaluation uses rational
arithmetic with the same integer-power convention, and walks every original operand for definedness. Skip
parameter-dependent tests only when their evaluated truth/domain follows from returned guards or a certified
dominating branch. If needed exact verification exhausts work or its size bounds, return a typed limit.
Clip using certified RealSet operations after checking the chart. A disagreement throws an internal error.

**Impact and acceptance.** The new factory depends on `symbolic` and is installed in the inequality group and
full install. Export options and result types through the root and inequalities subpath. Update the instance type,
manifests, conformance fixtures, API reference, changelog, bundle evidence and packed consumer. The shared
chart must preserve exact domain results, limits and existing callers. Check `domain-of`, `sign-chart`,
`real-set*`, factory groups, migration/conformance fixtures and public API typechecks, then build, bundle and
pack before the full hook gate. Verify full and group installs and serialized RealSet revival.

- Hand-derived sets for all six relations, repeat roots, signed divisor, rational holes, identically zero divisor,
  inverse-of-inverse, `x^0`, degree-five rational/algebraic roots and closedness. Exercise exact exponent
  `(2^53+1)-2^53` and decline `1+1e-17` as a noninteger exponent.
- Known factor products as independent membership oracles, including excluded poles before cancellation.
  Check side swapping, renaming, chain expansion and Boolean permutation under the same budget.
- Check `x<0 or 1/x>0` excludes zero, `x<0 or y>1` declines, `x>0 and y>1` carries a condition and
  `y==0` remains explicit in generic mode. Check both orders of `0<1 or a*x>0` and `0>1 and a*x>0`.
- Exercise clipping with an undecided endpoint, invalid input, unsupported functions, budget exhaustion and
  identical retry. Deliberately corrupt endpoint closedness to make independent verification reject a chart.

**Review record.** On 2026-11-30, the Codex project Architect reviewed draft `6a19a8397158` against
`911b22d` and returned revise. The revision replaces the rounded exponent path, retains nested divisor
guards, restricts unresolved Boolean parameter claims and specifies independent verification before clipping.
A fresh Codex project Architect reviewed revision `522cb86a6c75` and approved implementation with folds.
Arithmetic definedness is collected before Boolean pruning, with strict parameter judgments and explicit
target-free divisor guards. Exponent zero preserves the original base domain. An identically zero divisor
proves an empty domain. The verifier checks emitted membership at all rational boundaries, including
linear roots with inexact isolation brackets. Out-of-bound sample construction gives a typed limit.

### E4.4 Inequalities through monotone functions

Binding decisions 3, 4, 6, 8 and 9 constrain this chapter. The current rational path runs first with its existing conditions and original masks. Dispatch here only on a typed unsupported function result. Refactor the private entry so fallback shares the same starting counter and strict parameter context. Verified exact leaves can be combined by the same RealSet operations.

- Principles 1, 4, 5, 8. Share the E4.2 allowlist and registry facet collection behind an internal entry accepting multiple original operands and a caller work counter. For the fallback, do not use the E4.2 rounded polynomial reduction. Reduce each rational domain predicate with the E4.3 exact reader, as a relation against zero with all inherited guards. For a domain predicate that is itself a supported monotone expression use the same inverse logic recursively under the shared work budget. If a guard cannot be certified or expressed as a surviving parameter condition, decline. Add log(x^((2^53+1)-2^53))<=0 => (0,1] as an exact guard acceptance case. Capture and certify the domain of all Boolean operands before rewriting truth, including syntactically dominated leaves. Intersect once at the outer boundary. An unsupported or unrepresentable original domain is a typed decline. Check sqrt(x)>-1 gives [0,∞), log(x-1)<=0 gives (1,2], and sqrt(1/(x-1))<0 gives ∅ only if the original domain can be classified. Test an original hole in a rational child of a transformed formula.
- Principles 1, 3, 4, 5. Extract pure inverse builders for exp/log/sqrt from the isolation pack into a module shared with inequalities. Keep the isolation rule pack as the deliberate owner of inverse choices for now. Use the built-in registry meaning, arity and matching standard facets as the certificate for a classical inverse. MathJS overrides that leave the registry unchanged follow the E4.2 registry contract. The shared builders preserve the existing isolation rules and guards. Use E1 facet closedness to clamp each of six comparisons before inverting. For c within range, exp(u) relation c reduces to u relation log(c), log(u) to u relation exp(c), sqrt(u) to u relation c^2, with direction reversed for a certified decreasing inverse. Handle exp(u) compared to exp(v) and the corresponding same-function log/sqrt comparison by strict injectivity and intersect the original domains. For atan and acos, clamp the range using certified pi against 2|c| or |c| respectively. Invert zero exactly and reverse direction for acos. Other inverse images without representable endpoints decline. Exercise exp(x)>2, exp(x^2)>1, exp(x)>exp(2*x), atan(x)<2, atan(x)==0, sqrt(x)<3, sqrt(x)==0 and swapped operands. Symbolic thresholds decline under this chapter; registered or shadowed meanings without certification decline. A small case is log(x-1)<=0: log domain proves x>1, exp(0)=1 yields x-1<=1 and the intersection yields (1,2]. Without the original domain certificate return unsupported or limit, never (-∞,2].
- Principles 1, 4, 5. For abs or an even positive power, split against ±c or ±root(c), using the nonnegative range. Equality is a union of both sides; inequality uses the correct open/closed pair (for example abs(u)>=c, c>0, is u<=-c or u>=c). For powers whose inverse root is not rational, retain polynomial comparisons when u is rational and rely on E4.3 isolation. A nonrepresentable inverse declines. Test all six abs relations at negative, zero and positive rational thresholds and abs(2x-1)>=3.
- Principles 1, 4, 5, 8. Peel rational target-free additive/subtractive and multiplicative/divisive factors with exact sign, guarding zero. For mixed rational factors multiplying a transformed leaf, split by sign when the other side is zero and combine with the leaf's relation against zero; include zero explicitly. A nonzero threshold requiring a target-dependent inverse is supported only if the rewritten relation is in the existing decision class, otherwise decline. Never divide by an unknown sign. Cover exp(x)/x>0, x*log(x+2)<=0, -2*exp(x)<-4, and 0*log(x)>0.
- Principles 1, 5, 7, 8. Return rational residuals to the exact chapter 4.3 chart. An exp(r) or log(r) threshold can be an existing certified constant endpoint when the residual is exactly the target. If a translated, scaled or nonlinear preimage of an irrational threshold cannot be expressed with existing endpoint certificates, return unsupported with detail identifying the missing preimage. Existing endpoint serialization and limits apply. No approximated boundary is a solution certificate. Example exp(2*x)>2 declines while exp(x)>2 returns (log(2),∞). Terminate under one shared counter and distinguish limit from undecided endpoint order. Never drop surviving conditions when producing a partial result. Transcendental samples are used in tests only.
- Principles 3 and 4. Test full/group installations and certified endpoint revival, exact known answers, side swapping, condition and budget outcomes, original-domain recovery, pathological range boundaries and tight-budget retry. Include E4.3 regression, domain, sign chart, relevant isolation, group/pack and bundle checks. Update the API reference, conformance fixtures, chapter and changelog before the full gated commit. No new public result type is needed.

**Review record.** On 2026-11-30 the Codex project Architect reviewed draft
`0ec15ca11e12` against E4.3 and returned revise, then proceed with specified folds.
The implementation includes exact guard reduction, default registry checks, strict
subexpression recursion for nested guards, separate zero cases and shared endpoint
work. It retains the existing endpoint vocabulary and isolation guards.

### E4.5 Critical points and classification

Add math.criticalPoints(input, variable, options?) on a new symbolicjs/analysis install group. Keep the answer separate from SolveResult. Consume the E3 derivative and E4 certified domain/sign/endpoint owners. Use a focused trigonometric dependency only for exact, verified periodic derivative-zero families. The derivatives-only group remains independent. The plan covers E4.5 and an internal derivative/domain helper that E4.6 can consume. No E4.6 public operations in this commit.

- Principles 1, 4, 5, 8. Use the E4.4 certified original-domain walk and original guard reduction, exposed privately with the same polynomial/endpoint counter used by the sign fits and set operations. Preserve rational holes; certify the source expression before considering any normalized derivative. User-provided interval restricts the final set and supplies any contained boundary points. Treat assumptions as parameter-only through the existing E4 validation. Keep derivative work and refine budgets separate and shared from E3 (differentiateSteps/refineSteps), never refill within any family solver. Reject lexically unbound, opaque or unsupported input with typed diagnostics. Check a cancelled denominator, clipped identity/constant function, and a rounded power in a logarithm argument.
- Principles 1, 3, 4, 7. Differentiate in all mode using E3's own typed requirements. Reduce target-dependent conditions by solveInequality on their original conditions, and conjoin the target-free requirements that are needed by the reported stationary pieces. The established derivative region is intersection of original domain, expression domain of the derivative and all target conditions. The difference from the original domain is unresolved, not an assertion of nondifferentiability. Use certified sign charts f'=0, f'>0, f'<0 within the established region. Represent zero intervals and unresolved intervals explicitly. Add isolated unresolved points and included domain boundaries as point candidates, with deterministic origin precedence boundary > stationary > derivative-unestablished. Return a typed limit when set composition/order cannot prove the coverage claimed. Check abs(x), abs(x^2) at zero (derivative-unestablished until separately proven), x^4, x^3 and constant functions.
- Principles 1, 4, 5. For x*exp(-x), derivative is exp(-x)+exp(-x)*(-1)*x. Use a private, exact zero/sign-preserving normalization on the differentiated AST: flatten additive terms and extract a structurally common exp(u) factor only when the default registry defines it as strictly positive, retain the original derivative domain, and solve the residual exactly. One worked result is exp(-x)(1-x), whose derivative changes sign + to - at 1. Without positive-factor and domain evidence use the existing inequality methods or return partial. Pin -exp(x) sign, product-rule variants, and failure for an unsupported derivative.
- Principles 1, 5, 7. Classification may use the first-derivative sign test alone. Require a certified one-sided neighborhood in the actual clipped domain, derivative sign over that neighborhood and continuity of the original expression at the candidate from a recursive real-arithmetic/default registered continuity proof. Constants are continuous, rational operators require their existing definedness, and function calls need trusted standard continuity on their domains. For a two-sided point, + then - proves maximum, - then + minimum, same strict sign proves neither. One-sided included boundaries use the corresponding direction. Missing evidence, a singleton or a locally constant side yields unknown. Never classify by point sampling or failure of a sufficient differentiability condition. Verify x^3-3x, abs(x), x^4, x^3 and a closed end clipped on sqrt(x) or rational x^2. Do not classify poles excluded by the original domain.
- Principles 1, 4, 7. If derivative sign solving declines for an exact bare default sin(x) or cos(x) derivative, try the existing isolated trigonometric strategy on the literal zero equation. Require the default circular and inverse semantics and standard pi. Charge preprocessing and reserve a bounded solver work allowance. Surface verified complete periodic stationary families as a partial result with families, because classification intervals are unestablished. Adopt an explicit support guard: whole-real original and derivative domains, no extra conditions and no user interval; otherwise keep the region unresolved or return typed unsupported. Never label an approximate or unverified family exact. Check sin(x) and a clipped periodic input. If a formal derivative cannot be made explicit, keep the known domain as unresolved and report no invented isolated points.
- Principles 2, 3, 4, 7, 8. Public shape CriticalPointsResult: complete points with target, stationaryIntervals: RealSet, conditions/assumed and diagnostics, partial with points, stationaryIntervals, unresolvedStationarity: RealSet, classificationIncomplete: boolean and optional families and conditions/assumed, plus existing typed unsupported/limit kinds. A partial distinguishes unresolved stationarity from incomplete classification, including classification of any periodic families. Retain exactly known candidates with classification unknown if neighborhoods are undecided; this does not assert absence of additional candidates in unresolved regions. All points carry a certified RealSetEndpoint, origin and classification. Freeze result containers. Exercise full/group installations, exact endpoint revival through a singleton RealSet JSON, target renaming, diagnostics equivalence, retry and parameter guards. Update API manifests, module map, docs, conformance fixtures, package exports, packed-consumer verification and measured bundle ceilings. Run typecheck, affected derivative, domain, sign, endpoint and solver tests, build, pack, bundle and the full gate before commit.

**Review record.** On 2026-11-30 the Codex project Architect reviewed draft
`5756b8bb18ce` against `5a7ef86` and approved implementation after the specified
folds. The periodic path is restricted to a bare default derivative, and a
perturbed cosine is unresolved. Original, raw derivative and tidied derivative
domains all constrain the result. Unresolved derivative hypotheses and
classification are reported separately, and the point tests require certified
adjacent sign intervals. The analysis bundle includes the isolated trigonometric
strategy. Calculus retains its independent install.

### E4.6 Monotonicity and convexity intervals

Extend symbolicjs/analysis and the full installation with monotonicity(input, variable, options?) and convexity(input, variable, options?). Reuse AnalysisOptions, certified source and derivative domains, sign normalization and exact RealSet comparisons from E4.5. Keep separate discriminated result variants, with maximal nondegenerate RealSetPiece arrays: increasing/decreasing for monotonicity, convex/concave for convexity, plus conditions/assumed and diagnostics. A partial result retains certified intervals and a conservative unresolved region covering undecided signs, bridging and endpoint closure. Failure to certify any sign/domain evidence returns typed unsupported or limit. No new endpoint encoding.

- Principles 1, 4, 5, 8. Run one E3 derivative chain up to order one or two under its existing work budget and original/tidy requirements. Use E4.5 strict guarded signs and shared endpoint work. Restrict to the original clipped real domain. Never classify across a pole or unchecked conditional derivative region. Treat a sign result requiring an extra contradictory or unproved parameter assumption as unavailable. Exercise cancellation in x/x, clipping through exact algebraic boundaries, unknown functions, rational poles and parameter-dependent derivative signs, with both conditions modes.
- Principles 1, 4, 5. Define increasing and decreasing as strict. For each exact sign accumulate all open intervals where f' is positive or negative, respectively. Join across a single certified isolated f'=0 when both adjacent open pieces have the same sign and f is continuous there. A nondegenerate flat interval prevents strict increase or decrease across it. Mark gaps in derivative evidence unresolved, including isolated unestablished points when bridging has not been certified. Clip closures to the original domain so a pole stays open, and close finite endpoints where relative continuity is proven. One worked case is x^3: derivative has positive sign on both sides and zero at 0, so the resulting interval is all reals. Contrasting acceptance includes -x^3, x^2 (two closed rays meeting at zero), constant and x/x (neither strict property), and 1/x (two decreasing rays separated by a pole).
- Principles 1, 4, 5, 7. Convex and concave have the standard non-strict chord definitions. Use complete f''>=0 and f''<=0 charts on the established region, including affine regions in both. Joining across an isolated zero of f'' is allowed when the second derivative evidence covers it. Do not infer convexity across a point with unestablished f'' from the signs alone, since two affine regions can meet at a downward cusp. Extend to a finite adjacent endpoint only on proven continuity of f there. A missing bridge gives partial with the unresolved region, even when both adjacent intervals were classified. Apply closure after deciding bridges and retain each interval in the ordered array. Check x^4, -x^4, x^2, 1/x, log(x), exp(-x^2), affine and constant expressions, and cusp/unsupported second derivative input.
- Principles 2, 3, 4, 7 and 8. Complete results carry maximal intervals when all derivative regions are accounted for and continuity supports endpoint closure. Partial means the reported intervals are certified, but may be smaller than maximal because a missing bridge or sign could not be decided. Adjacent opposing intervals may share a closed endpoint. Keep arrays, pieces, result and diagnostics frozen. Compare equivalent expressions, swapped clipped components, full/group install, same budget retry and direct independent signs or chord inequalities. Exercise unsupported and resource-limited paths. Update the manifest, docs, fixtures, bundle and packed-consumer checks. Run targeted derivative/domain/critical/endpoint regressions, per-package checks and the full verified chapter commit.

**Review record.** On 2026-11-30 the Codex project Architect reviewed draft
`9be904cd679b` against the E4 roadmap and E4.5 evidence code. The verdict was
revise, then proceed with the specified folds. The implementation omits
degenerate intervals, keeps closure separate from bridge selection, and
includes undecided charts and closures in partial coverage. It checks the
Gaussian curvature cuts at both algebraic endpoints and exercises shared
budget clipping and both installs.

## Verification and release

- The full gate passed per chapter. The packed install groups and E4 operations also passed a compatibility check with MathJS 15.3.0.
- Epic close:
  - CHANGELOG `0.11.0`;
  - `docs/api.md` "Real sets and inequalities";
  - `docs/algorithms.md` (sign charts, direction tracking);
  - conformance fixtures;
  - bundle budgets.

## Computational acceptance

Apply [principles 1, 3, 4, 5 and 8](../computational-principles.md). Compare equivalent factorizations and Boolean operand orders across successful and unresolved results. Isolate `-sqrt(2)` and `+sqrt(2)` from the same polynomial; ensure they compare unequal. Represent the positive root using two polynomials sharing that factor and prove equality for the matching root. Force a small refinement budget for close distinct roots and verify there is no false equality or complete partition.

## Risks

- **Exact root ordering** across endpoint representations. Refine certified enclosures within budget. Return `partial` only when the known and undecided regions have sound enclosures; otherwise return `limit` on exhaustion.
- **`RealSet` endpoint equality for radicals** (`sqrt(2)` against `2/sqrt(2)`). Use
  E1.5 normalization, then exact difference sign.
- **Silent loss of solutions when a sign split is skipped.** Every unhandled sign
  case is `unsupported`, never dropped.

### Review record

| Date | Revision | Reviewer | Verdict | Disposition |
|---|---|---|---|---|
| 2026-11-29 | E4.1a draft (working tree on `827ba3d`), review 8 | symbolicjs `architect`, Claude Code | revise (R1–R10; R1 needs a second pass) | folded in the revised E4.1a; the number reading follows the library convention (shortest decimal), no exception recorded |
| 2026-11-29 | E4.1b draft (working tree on `165990f`), review 10 | symbolicjs `architect`, Claude Code | revise (items 1–8; items 1 to 3 need a second pass) | folded in the revised E4.1b; deviation from R1-C's cluster closure recorded with its cost |
| 2026-11-29 | E4.2 draft (working tree on `0d19083`), review 13 | symbolicjs `architect`, Claude Code | revise (items 1–7; items 1 to 3 need a second pass) | folded in the revised E4.2 (allowlist walk, registry `domain` facet, one-counter sign chart); decision 5 amended with `complex-domain` and `unsupported-node` |
| 2026-11-29 | E4.2 revised, review 14 (second pass, items 1 to 3) | symbolicjs `architect`, Claude Code | proceed with folds (items 1–14, no further pass) | folded as the "Folds from review 14" block; corrects `nthRoot(u, 0)`, dedup, endpoint mechanism, per-polynomial factoring, `interval` and one counter, constants, hyperbolics, divergence record |
| 2026-11-29 | E4.1c draft (working tree on `e016f93`), review 12 | symbolicjs `architect`, Claude Code | revise (items 1–12; items 1, 2, 5 asked for a second pass) | folded; items 1, 2, 5 adopt option (a) literally and are verified by the zero-guard harness instead of a second pass (recorded) |
| 2026-11-29 | E4.1b revised, review 11 (second pass, items 1 to 3) | symbolicjs `architect`, Claude Code | proceed with folds (items 1–8, no further pass) | folded: closedness convention (under closed, over open), dispatcher rounds and termination, canonical bracket, budget units and phases, acceptance fixes, raw-input order, `equalEndpoints` across kinds, internal `defineExtensionEndpoint` |
| 2026-11-29 | E4.1a second pass, review 9 | symbolicjs `architect`, Claude Code | revise (R1-A to R1-F, R2 fixes) | R2 fixes, R1-E and the line-33 table fold adopted; **R1-A to R1-D deferred to E4.1b by scope narrowing** (no publication before 0.11.0), recorded here for the maintainer; the narrowed plan is implemented without a third pass because it removes the contested surface and adds none |

## Review decisions (binding)

1. **Exact algebraic endpoints and one comparator.**
   - A root of an irreducible factor with no radical form is exact: the pair
     (square-free integer polynomial, isolating rational interval) from E2.7. It is
     marked exact, printed with a bracket approximation, and never makes a result
     `partial`. It is internal data, not RootOf.
   - The `RealSet` comparator covers every endpoint kind:
     - rationals: exact comparison;
     - algebraic numbers: disjoint certified intervals prove order. For overlapping intervals, equality requires an isolated root of the polynomial gcd certified to be the represented root in both intervals. A shared polynomial factor alone proves nothing about which roots were selected. Refine or count roots until equality or strict order is certified, subject to the budget;
     - transcendental closed constants (`log(2)`): a certified interval enclosure
       with bounded precision escalation.
   - A bounded undecided comparison permits `partial` with disjoint `inside: RealSet` and `undecided: RealSet` covering all possible solutions between them. If sound regions cannot be represented, return `limit`.
   - The public `RealSet` constructor may throw a `RangeError` on incomparable
     endpoints. Internal operations and the `interval` intersection never throw.
2. **Monotonicity and convexity return maximal intervals** (`readonly Interval[]`
   for `increasing`, `decreasing`, `convex` and `concave`), not one union.
   - Merge across an isolated zero of f′ where f is continuous: x³ is increasing on
     ℝ.
   - Endpoints are closed where f is defined and continuous.
   - Never merge across a pole or a discontinuity.
3. **E4.4 soundness:**
   - **Range clamping:** an E1 range facet (infimum and supremum, and whether each
     is attained) splits on where c lies relative to the range. `sqrt(x) > -1` is
     [0, ∞) and `atan(x) < 2` is ℝ. A symbolic c returns `unsupported`.
   - **Strict monotonicity:** `'increasing'` means strict on the domain. Inverses
     come from the isolation rule pack, the single owner.
   - **Multiplying by an expression:** keep or flip the direction only for a
     strictly positive or strictly negative multiplier. A sign split includes the
     zero case, evaluated separately.
   - **Even powers:** `u^2 < c` is empty when c < 0, and `abs(u) < sqrt(c)` when
     c ≥ 0. `u^2 > c` is the whole domain when c < 0.
   - **Domain:** every chain intersects with `domainOf` of the original inequality
     (both sides).
4. **E4.3:**
   - Intersect with the **original** domain. Internal `together` and `solveEquation` calls
     run in canonical `'all'` mode, so `(x-1)/(x-1) > 0` excludes 1.
   - Roots are ordered with the comparator from decision 1.
   - Every order and sign decision involving parameters must be proven under the
     assumptions; otherwise `unsupported`. `a*x > 0` needs the sign of `a`.
   - Generic mode moves only zero-set exclusions to `assumed`.
5. **Result shapes:**

   ```ts
   {kind: 'set', target, value: RealSet, conditions, assumed?, steps?}
     | {kind: 'partial', target, inside, undecided, reason}
     | unsupported
     | limit
   ```

   - The `unsupported` reasons are `parametric-endpoints`, `not-univariate`,
     `unsupported-function`, `trigonometric`, `undecided-order` and (amendment 2026-11-29, E4.2) `complex-domain` and `unsupported-node`.
   - `CriticalPointsResult` is defined in full (points, conditions, `assumed`;
     `partial` with families; `unsupported`; `limit`).
   - Each point carries `origin: 'stationary' | 'derivative-unestablished' | 'boundary'`.
     E3 conditions are sufficient, not necessary, so a condition boundary is not
     labelled non-differentiable.
   - Classification is `minimum | maximum | neither | unknown`. Inflection belongs to
     `convexity`.
6. **Placement:**
   - The `RealSet` class (rational and infinite comparison, with a pluggable
     comparator) goes in `symbolicjs/core`.
   - `solveInequality`, `domainOf`, and the algebraic and transcendental
     comparators go in `symbolicjs/inequalities`, which depends on `algebra` through E4.4.
   - `criticalPoints`, `monotonicity` and `convexity` live in `analysis`, as specified by the roadmap install-group graph.
7. **Parameters:** endpoints whose order the assumptions do not decide give
   `unsupported` in E4. There are no ad-hoc conditional sets.
8. **Input and JSON:**
   - On the common defined domain, chained `a < x < b` is an intersection. Evaluate `!=` by exact nonzero sign on the original common domain. In particular, `1/x != 0` excludes 0, and `(x-1)/(x-1) != 1` is empty. An incomplete equality search cannot produce a complete complement.
   - For supported `and`/`or` compose certified truth, falsity and undecided regions on the declared predicate domain. In a conjunction a known false decides the result; in a disjunction a known true decides it. Otherwise propagate unresolved operands. Return `limit` or `unsupported` when a sound partial set cannot be represented. Preserve the declared common domain (undefined operands are not false); exercise both operand orders, including overlapping unresolved regions.
   - `RealSet` is a plain immutable class with `toJSON` and
     `RealSet.fromJSON(json, math)`. It is not registered as a MathJS type.
9. **Verification:**
   - Exact rational evaluation at sample points is a runtime check for polynomial
     and rational inequalities.
   - For transcendental inequalities, sampling is a test oracle only.

**Amendment to decision 1 (2026-11-29, E4.1b):** the exact algebraic endpoint is the pair (primitive irreducible integer
polynomial of degree ≥ 2 with positive leading coefficient, 0-based index among its distinct real roots); the isolating
bracket is derived and printed, not part of the identity. The public set operations and predicates throw
`RealSetComparisonError` on a comparison the budget cannot decide; internal operations never throw and return `partial`.

**Optional:** a general continuity sign chart (complete zero set, plus domain and
discontinuity points, then one certified sign per piece), for `f(x) > g(x)` with the
target on both sides.

